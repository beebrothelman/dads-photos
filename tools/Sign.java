import java.io.FileInputStream;
import java.nio.file.*;
import java.security.*;
import java.util.Base64;

/** Signs a file with the app's own key, for Screens.java to check.  java tools/Sign.java keystore file   (password in APP_KEY_PASS) */
class Sign {
    public static void main(String[] a) throws Exception {
        char[] p = System.getenv("APP_KEY_PASS").toCharArray();
        KeyStore k = KeyStore.getInstance("PKCS12");
        try (FileInputStream i = new FileInputStream(a[0])) { k.load(i, p); }
        PrivateKey key = (PrivateKey) k.getKey("dadsphotos", p);
        Signature s = Signature.getInstance("SHA256with" + (key.getAlgorithm().equals("RSA") ? "RSA" : "ECDSA"));
        s.initSign(key);
        s.update(Files.readAllBytes(Path.of(a[1])));
        System.out.println(Base64.getEncoder().encodeToString(s.sign()));
    }
}
