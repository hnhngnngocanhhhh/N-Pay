package com.npay.backend.api;


import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;


@RestController
@RequestMapping("/api/solana")
public class SolanaVerificationController {
    private static final String DEVNET_RPC = "https://api.devnet.solana.com";
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private final ObjectMapper mapper = new ObjectMapper();


    @GetMapping("/verify")
    public ResponseEntity<?> verify(@RequestParam String signature) {
        if (signature == null || signature.length() < 60 || signature.length() > 100) {
            return ResponseEntity.badRequest().body(Map.of("confirmed", false, "message", "Transaction signature không hợp lệ."));
        }
        try {
            String payload = mapper.writeValueAsString(Map.of(
                    "jsonrpc", "2.0", "id", 1, "method", "getSignatureStatuses",
                    "params", new Object[]{new String[]{signature}, Map.of("searchTransactionHistory", true)}));
            HttpRequest request = HttpRequest.newBuilder(URI.create(DEVNET_RPC))
                    .timeout(Duration.ofSeconds(12))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload)).build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("confirmed", false, "message", "Solana RPC không phản hồi."));
            }
            JsonNode root = mapper.readTree(response.body());
            JsonNode value = root.path("result").path("value").path(0);
            String confirmation = value.path("confirmationStatus").asText("");
            boolean confirmed = value.isObject() && value.path("err").isNull()
                    && ("confirmed".equals(confirmation) || "finalized".equals(confirmation));
            return ResponseEntity.ok(Map.of("confirmed", confirmed, "confirmationStatus", confirmation,
                    "signature", signature, "message", confirmed ? "Transaction đã được xác nhận trên Devnet." : "Transaction chưa confirmed hoặc có lỗi."));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("confirmed", false, "message", "Không thể truy vấn Solana Devnet lúc này."));
        }
    }
}
