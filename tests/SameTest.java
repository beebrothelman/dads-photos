package media.cj.photos;

import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;

/** Scores every pair of pictures in a folder: prints "score a b". tests/same.py makes the pictures and judges the scores. */
public class SameTest {
    public static void main(String[] a) throws Exception {
        File[] f = new File(a[0]).listFiles((d, n) -> n.endsWith(".png"));
        java.util.Arrays.sort(f);
        Same.Spots[] s = new Same.Spots[f.length];
        for (int i = 0; i < f.length; i++) {
            BufferedImage b = ImageIO.read(f[i]);
            double z = Math.min(1, Same.SIDE / (double) Math.max(b.getWidth(), b.getHeight()));
            int w = (int) Math.round(b.getWidth() * z), h = (int) Math.round(b.getHeight() * z);
            BufferedImage o = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
            o.createGraphics().drawImage(b.getScaledInstance(w, h, java.awt.Image.SCALE_AREA_AVERAGING), 0, 0, null);
            int[] px = o.getRGB(0, 0, w, h, null, 0, w);
            for (int k = 0; k < px.length; k++) px[k] = (((px[k] >> 16) & 255) * 3 + ((px[k] >> 8) & 255) * 6 + (px[k] & 255)) / 10;
            s[i] = Same.of(px, w, h);
        }
        long t = System.nanoTime();
        for (int i = 0; i < f.length; i++) for (int j = 0; j < i; j++) System.out.println(Same.score(s[i], s[j]) + " " + f[i].getName() + " " + f[j].getName());
        System.err.println((System.nanoTime() - t) / 1e6 / (f.length * (f.length - 1) / 2) + " ms a pair");
    }
}
