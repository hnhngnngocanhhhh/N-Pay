package com.npay.backend.wallet;

import org.springframework.stereotype.Service;
import java.math.BigInteger;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class WalletService {
    private static final String BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    private static final BigInteger BASE = BigInteger.valueOf(58);
    private final Map<String, String> wallets = new ConcurrentHashMap<>();
    private static final String[] MEMBERS = {"Ngọc Anh", "Tuyết Nhi", "Kim Nguyên", "Đỗ Nhi"};

    public Map<String, String> getWallets() {
        return Map.copyOf(wallets);
    }

    public String link(String member, String address) {
        requireMember(member);
        if (!isValidSolanaAddress(address)) {
            throw new IllegalArgumentException("Địa chỉ ví Solana không hợp lệ: cần Base58 mã hóa public key 32 byte.");
        }
        for (Map.Entry<String, String> entry : wallets.entrySet()) {
            if (!entry.getKey().equals(member) && entry.getValue().equals(address)) {
                throw new IllegalArgumentException("Ví này đã được liên kết với thành viên " + entry.getKey() + ".");
            }
        }
        wallets.put(member, address);
        return address;
    }

    public void unlink(String member) {
        requireMember(member);
        wallets.remove(member);
    }

    private void requireMember(String member) {
        if (member == null || !java.util.Arrays.asList(MEMBERS).contains(member)) {
            throw new IllegalArgumentException("Thành viên không hợp lệ.");
        }
    }


    public static boolean isValidSolanaAddress(String address) {
        if (address == null || address.length() < 32 || address.length() > 44) return false;
        BigInteger value = BigInteger.ZERO;
        for (int i = 0; i < address.length(); i++) {
            int digit = BASE58.indexOf(address.charAt(i));
            if (digit < 0) return false;
            value = value.multiply(BASE).add(BigInteger.valueOf(digit));
        }
        int leadingZeros = 0;
        while (leadingZeros < address.length() && address.charAt(leadingZeros) == '1') leadingZeros++;
        int decodedBytes = (value.equals(BigInteger.ZERO) ? 0 : (value.bitLength() + 7) / 8) + leadingZeros;
        return decodedBytes == 32;
    }
}
