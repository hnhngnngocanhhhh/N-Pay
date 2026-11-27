package com.npay.backend.controller;

import com.npay.backend.entity.*;
import com.npay.backend.repository.*;
import com.npay.backend.service.GroupFundService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@CrossOrigin("*")
@RequiredArgsConstructor
public class GroupFundController {

    private final GroupFundService groupFundService;
    private final GroupMemberRepository groupMemberRepository;
    private final ActivityRepository activityRepository;
    private final BalanceLedgerRepository balanceLedgerRepository;

    @GetMapping("/groups/{groupId}/members")
    public List<GroupMember> getMembers(@PathVariable Long groupId) {
        return groupMemberRepository.findByGroupId(groupId);
    }

    @GetMapping("/groups/{groupId}/activities")
    public List<Activity> getActivities(@PathVariable Long groupId) {
        return activityRepository.findByGroupIdOrderByCreatedAtDesc(groupId);
    }

    @GetMapping("/groups/{groupId}/ledger")
    public List<BalanceLedger> getLedger(@PathVariable Long groupId) {
        return balanceLedgerRepository.findByGroupIdOrderByCreatedAtDesc(groupId);
    }

    @PostMapping("/groups/{groupId}/deposit")
    public ResponseEntity<?> deposit(@PathVariable Long groupId, @RequestBody DepositRequest req) {
        try {
            GroupMember updated = groupFundService.depositFund(
                    groupId, req.getUserId(), req.getAmount(), req.getTxSignature());
            return ResponseEntity.ok(updated);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/groups/{groupId}/activities")
    public ResponseEntity<?> createActivity(@PathVariable Long groupId, @RequestBody CreateActivityRequest req) {
        try {
            Activity created = groupFundService.createSharedActivity(
                    groupId,
                    req.getCreatedBy(),
                    req.getTitle(),
                    req.getCategory(),
                    req.getTotalAmount(),
                    req.getParticipantMemberIds(),
                    req.isEvadeIfInsufficient()
            );
            return ResponseEntity.ok(created);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @Data
    public static class DepositRequest {
        private Long userId;
        private Long amount;
        private String txSignature;
    }

    @Data
    public static class CreateActivityRequest {
        private Long createdBy;
        private String title;
        private String category;
        private Long totalAmount;
        private List<Long> participantMemberIds;
        private boolean evadeIfInsufficient;
    }
}