package com.npay.backend.api;


import com.npay.backend.wallet.WalletService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.Map;


@RestController
@RequestMapping("/api/wallets")
public class WalletController {
    private final WalletService walletService;
    public WalletController(WalletService walletService) { this.walletService = walletService; }

    public record LinkWalletRequest(String address) {}
    public record WalletResponse(String member, String address, String message) {}
    public record ApiError(String message) {}

    @GetMapping
    public Map<String, String> listWallets() { return walletService.getWallets(); }

    @PutMapping("/{member}")
    public ResponseEntity<?> link(@PathVariable String member, @RequestBody LinkWalletRequest request) {
        try {
            String address = walletService.link(member, request == null ? null : request.address());
            return ResponseEntity.ok(new WalletResponse(member, address, "Liên kết ví thành công."));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(new ApiError(ex.getMessage()));
        }
    }


    @DeleteMapping("/{member}")
    public ResponseEntity<?> unlink(@PathVariable String member) {
        try {
            walletService.unlink(member);
            return ResponseEntity.ok(new WalletResponse(member, null, "Đã hủy liên kết ví."));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(new ApiError(ex.getMessage()));
        }
    }
}
