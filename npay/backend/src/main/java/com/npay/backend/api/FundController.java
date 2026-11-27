package com.npay.backend.api;


import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.*;


@RestController
@RequestMapping("/api/funds")
public class FundController {
    private static final long LIMIT = 300_000L;
    private static final LinkedHashMap<String, Long> balances = new LinkedHashMap<>();
    static {
        balances.put("Ngọc Anh", 0L);
        balances.put("Tuyết Nhi", 0L);
        balances.put("Kim Nguyên", 0L);
        balances.put("Đỗ Nhi", 0L);
    }
    public record DepositRequest(String member, long amount) {}
    public record DepositResponse(String member, long balance, long limit, String message) {}
    public record ApiError(String message) {}


    @GetMapping
    public synchronized Map<String, Object> getState() {
        return Map.of("balances", new LinkedHashMap<>(balances), "limit", LIMIT);
    }
    @PostMapping("/deposit")
    public synchronized ResponseEntity<?> deposit(@RequestBody DepositRequest request) {
        if (request == null || request.member() == null || !balances.containsKey(request.member()))
            return ResponseEntity.badRequest().body(new ApiError("Thành viên không hợp lệ."));
        if (request.amount() <= 0)
            return ResponseEntity.badRequest().body(new ApiError("Số tiền nạp phải lớn hơn 0."));
        long current = balances.get(request.member());
        if (current + request.amount() > LIMIT)
            return ResponseEntity.badRequest().body(new ApiError("Vượt hạn mức 300.000 VNĐ."));
        long updated = current + request.amount();
        balances.put(request.member(), updated);
        return ResponseEntity.ok(new DepositResponse(request.member(), updated, LIMIT, "Nạp quỹ thành công."));
    }
    @PostMapping("/reset")
    public synchronized Map<String, String> reset() {
        balances.replaceAll((name, value) -> 0L);
        return Map.of("message", "Đã đặt lại số dư backend.");
    }
}
