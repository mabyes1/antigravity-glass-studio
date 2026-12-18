param(
  [Parameter(Mandatory = $true)][string]$InputPath,
  [Parameter(Mandatory = $true)][string]$OutputPath,
  [int]$MaxWidth = 1536
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$code = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class ChromaKeyProcessor {
    public static string ProcessAtlas(string inputPath, string outputPath, int maxWidth) {
        using (Bitmap srcRaw = new Bitmap(inputPath)) {
            int outW = srcRaw.Width;
            int outH = srcRaw.Height;
            if (maxWidth > 0 && outW > maxWidth) {
                double scale = (double)maxWidth / outW;
                outW = maxWidth;
                outH = Math.Max(2, (int)Math.Round(outH * scale));
            }
            // Ensure even dimensions for exact 2x2 quadrants
            outW = (outW / 2) * 2;
            outH = (outH / 2) * 2;

            using (Bitmap bmp = new Bitmap(outW, outH, PixelFormat.Format32bppArgb)) {
                using (Graphics g = Graphics.FromImage(bmp)) {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.SmoothingMode = SmoothingMode.HighQuality;
                    g.DrawImage(srcRaw, 0, 0, outW, outH);
                }

                Rectangle rect = new Rectangle(0, 0, outW, outH);
                BitmapData data = bmp.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
                int stride = data.Stride;
                byte[] buf = new byte[stride * outH];
                Marshal.Copy(data.Scan0, buf, 0, buf.Length);

                // Check if image already has real alpha transparency
                int preTransparent = 0;
                for (int y = 0; y < outH; y += 2) {
                    for (int x = 0; x < outW; x += 2) {
                        if (buf[y * stride + x * 4 + 3] < 245) preTransparent++;
                    }
                }
                bool alreadyAlpha = preTransparent > (outW * outH / 4) * 0.15;

                if (!alreadyAlpha) {
                    // Sample border corners to determine dominant key color
                    int[] sx = { 4, outW - 5, 4, outW - 5, outW / 2, outW / 2 };
                    int[] sy = { 4, 4, outH - 5, outH - 5, 4, outH - 5 };
                    long sumR = 0, sumG = 0, sumB = 0;
                    for (int i = 0; i < sx.Length; i++) {
                        int o = sy[i] * stride + sx[i] * 4;
                        sumB += buf[o]; sumG += buf[o + 1]; sumR += buf[o + 2];
                    }
                    double keyR = sumR / (double)sx.Length;
                    double keyG = sumG / (double)sx.Length;
                    double keyB = sumB / (double)sx.Length;
                    bool isGreenKey = keyG > keyR + 40 && keyG > keyB + 40;

                    bool[] visited = new bool[outW * outH];
                    bool[] isBg = new bool[outW * outH];
                    Queue<int> q = new Queue<int>(outW * 4);

                    Func<int, bool> matchesKey = (idx) => {
                        int y = idx / outW;
                        int x = idx - y * outW;
                        int o = y * stride + x * 4;
                        int b = buf[o], gVal = buf[o + 1], r = buf[o + 2];
                        if (isGreenKey) {
                            int dom = gVal - Math.Max(r, b);
                            return dom > 28 && gVal > 85;
                        }
                        double dr = r - keyR, dg = gVal - keyG, db = b - keyB;
                        return (dr * dr + dg * dg + db * db) < 4200;
                    };

                    // Seed all four image borders + center cross gutters
                    Action<int, int> seed = (x, y) => {
                        int idx = y * outW + x;
                        if (!visited[idx] && matchesKey(idx)) {
                            visited[idx] = true;
                            isBg[idx] = true;
                            q.Enqueue(idx);
                        }
                    };
                    for (int x = 0; x < outW; x++) {
                        seed(x, 0); seed(x, outH - 1);
                        seed(x, outH / 2 - 1); seed(x, outH / 2);
                    }
                    for (int y = 0; y < outH; y++) {
                        seed(0, y); seed(outW - 1, y);
                        seed(outW / 2 - 1, y); seed(outW / 2, y);
                    }

                    int[] dx = { -1, 1, 0, 0 };
                    int[] dy = { 0, 0, -1, 1 };
                    while (q.Count > 0) {
                        int cur = q.Dequeue();
                        int cy = cur / outW;
                        int cx = cur - cy * outW;
                        for (int k = 0; k < 4; k++) {
                            int nx = cx + dx[k], ny = cy + dy[k];
                            if (nx < 0 || nx >= outW || ny < 0 || ny >= outH) continue;
                            int nidx = ny * outW + nx;
                            if (!visited[nidx] && matchesKey(nidx)) {
                                visited[nidx] = true;
                                isBg[nidx] = true;
                                q.Enqueue(nidx);
                            }
                        }
                    }

                    // Also remove enclosed pure-chroma-green pockets (e.g. inside gyroscope rings / jellyfish tentacles)
                    if (isGreenKey) {
                        for (int y = 0; y < outH; y++) {
                            for (int x = 0; x < outW; x++) {
                                int idx = y * outW + x;
                                if (isBg[idx]) continue;
                                int o = y * stride + x * 4;
                                int b = buf[o], gVal = buf[o + 1], r = buf[o + 2];
                                if ((gVal - Math.Max(r, b)) > 34 && gVal > 90) {
                                    isBg[idx] = true;
                                }
                            }
                        }
                    }

                    // Mark pixels adjacent (within 2px) to bg for smooth anti-aliased edge feathering + spill suppression
                    byte[] nearBg = new byte[outW * outH];
                    for (int y = 1; y < outH - 1; y++) {
                        for (int x = 1; x < outW - 1; x++) {
                            int idx = y * outW + x;
                            if (isBg[idx]) continue;
                            if (isBg[idx - 1] || isBg[idx + 1] || isBg[idx - outW] || isBg[idx + outW]) {
                                nearBg[idx] = 1;
                            }
                        }
                    }
                    for (int y = 1; y < outH - 1; y++) {
                        for (int x = 1; x < outW - 1; x++) {
                            int idx = y * outW + x;
                            if (isBg[idx] || nearBg[idx] == 1) continue;
                            if (nearBg[idx - 1] == 1 || nearBg[idx + 1] == 1 || nearBg[idx - outW] == 1 || nearBg[idx + outW] == 1) {
                                nearBg[idx] = 2;
                            }
                        }
                    }

                    for (int y = 0; y < outH; y++) {
                        for (int x = 0; x < outW; x++) {
                            int idx = y * outW + x;
                            int o = y * stride + x * 4;
                            if (isBg[idx]) {
                                buf[o] = 0; buf[o + 1] = 0; buf[o + 2] = 0; buf[o + 3] = 0;
                                continue;
                            }
                            if (isGreenKey) {
                                int b = buf[o], gVal = buf[o + 1], r = buf[o + 2];
                                int maxRB = Math.Max(r, b);
                                int spill = gVal - maxRB;
                                if (nearBg[idx] > 0) {
                                    // Soft alpha matte + strong green despill on border ring
                                    if (spill > 0) {
                                        double alphaFrac = nearBg[idx] == 1
                                            ? Math.Max(0.0, Math.Min(1.0, 1.0 - (spill / 42.0)))
                                            : Math.Max(0.25, Math.Min(1.0, 1.0 - (spill / 70.0)));
                                        buf[o + 3] = (byte)Math.Round(alphaFrac * 255.0);
                                        buf[o + 1] = (byte)Math.Min(gVal, (int)Math.Round(maxRB * 0.96 + (r + b) * 0.02));
                                    }
                                } else if (spill > 6) {
                                    // Subtle global green bounce-light suppression on reflective titanium/glass
                                    buf[o + 1] = (byte)Math.Min(gVal, maxRB + 4);
                                }
                            }
                        }
                    }
                }

                // Compute per-quadrant non-transparent coverage stats
                int qw = outW / 2, qh = outH / 2;
                double[] cov = new double[4];
                for (int qIdx = 0; qIdx < 4; qIdx++) {
                    int x0 = (qIdx % 2) * qw, y0 = (qIdx / 2) * qh;
                    int opaque = 0;
                    for (int y = y0; y < y0 + qh; y++) {
                        for (int x = x0; x < x0 + qw; x++) {
                            if (buf[y * stride + x * 4 + 3] > 24) opaque++;
                        }
                    }
                    cov[qIdx] = Math.Round(100.0 * opaque / (qw * qh), 1);
                }

                Marshal.Copy(buf, 0, data.Scan0, buf.Length);
                bmp.UnlockBits(data);
                bmp.Save(outputPath, ImageFormat.Png);
                return String.Format("{{\"width\":{0},\"height\":{1},\"alreadyAlpha\":{2},\"quadrantCoveragePct\":[{3},{4},{5},{6}]}}",
                    outW, outH, alreadyAlpha ? "true" : "false", cov[0], cov[1], cov[2], cov[3]);
            }
        }
    }
}
'@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing
$dir = Split-Path -Parent $OutputPath
if ($dir) { New-Item -ItemType Directory -Force $dir | Out-Null }
[ChromaKeyProcessor]::ProcessAtlas($InputPath, $OutputPath, $MaxWidth)
