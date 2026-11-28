import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;

import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.GZIPOutputStream;

public class MvnwQrGenerator {
    private static final int CHUNK_SIZE = 2000;

    public static void main(String[] args) throws Exception {
        byte[] rawBytes = Files.readAllBytes(Path.of("mvnw"));

        String compressedBase64 = compressAndEncode(rawBytes);

        int totalParts = (int) Math.ceil((double) compressedBase64.length() / CHUNK_SIZE);
        System.out.println("Tổng số mã QR cần tạo: " + totalParts);

        for (int i = 0; i < totalParts; i++) {
            int start = i * CHUNK_SIZE;
            int end = Math.min(start + CHUNK_SIZE, compressedBase64.length());
            String chunk = compressedBase64.substring(start, end);

            String payload = String.format("[%d/%d]%s", i + 1, totalParts, chunk);
            String fileName = String.format("mvnw_qr_part_%d.png", i + 1);

            generateQrImage(payload, Path.of(fileName), 600, 600);
            System.out.println("Đã tạo: " + fileName);
        }
    }

    private static String compressAndEncode(byte[] data) throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (GZIPOutputStream gzipOut = new GZIPOutputStream(baos)) {
            gzipOut.write(data);
        }
        return Base64.getEncoder().encodeToString(baos.toByteArray());
    }

    private static void generateQrImage(String text, Path outputPath, int width, int height) throws Exception {
        Map<EncodeHintType, Object> hints = new HashMap<>();
        hints.put(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.L); // Mức L để chứa tối đa dữ liệu
        hints.put(EncodeHintType.CHARACTER_SET, "UTF-8");
        hints.put(EncodeHintType.MARGIN, 2);

        QRCodeWriter qrCodeWriter = new QRCodeWriter();
        BitMatrix bitMatrix = qrCodeWriter.encode(text, BarcodeFormat.QR_CODE, width, height, hints);
        MatrixToImageWriter.writeToPath(bitMatrix, "PNG", outputPath);
    }
}