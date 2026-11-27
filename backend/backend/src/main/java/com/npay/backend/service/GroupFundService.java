package com.npay.backend.service;

import com.npay.backend.entity.*;
import com.npay.backend.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class GroupFundService {

    private final GroupMemberRepository groupMemberRepository;
    private final ActivityRepository activityRepository;
    private final ActivityParticipantRepository activityParticipantRepository;
    private final InternalLoanRepository internalLoanRepository;
    private final BalanceLedgerRepository balanceLedgerRepository;

    private static final long QUOTA_LIMIT = 300_000L;

    @Transactional
    public GroupMember depositFund(Long groupId, Long userId, Long amount, String txSignature) {
        if (amount == null || amount <= 0) {
            throw new IllegalArgumentException("Số tiền nạp phải lớn hơn 0");
        }

        GroupMember member = groupMemberRepository.findByGroupIdAndUserId(groupId, userId)
                .orElseThrow(() -> new IllegalArgumentException("Không tìm thấy thành viên trong nhóm"));

        if ("BANNED".equals(member.getStatus()) && member.getBannedUntil() != null
                && LocalDateTime.now().isBefore(member.getBannedUntil())) {
            throw new IllegalStateException("Tài khoản đang bị khóa 7 ngày đến " + member.getBannedUntil());
        }

        long before = member.getLockedBalance();
        long after = before + amount;
        if (after > QUOTA_LIMIT) {
            throw new IllegalArgumentException("Vượt hạn mức quỹ cá nhân cố định 300.000 VNĐ");
        }

        member.setLockedBalance(after);
        if (after == QUOTA_LIMIT) {
            member.setQuotaCompleted(true);
        }
        if ("BANNED".equals(member.getStatus()) && member.getBannedUntil() != null
                && LocalDateTime.now().isAfter(member.getBannedUntil())) {
            member.setStatus("ACTIVE");
            member.setBannedUntil(null);
        }
        groupMemberRepository.save(member);

        balanceLedgerRepository.save(BalanceLedger.builder()
                .groupId(groupId)
                .memberId(member.getId())
                .entryType("DEPOSIT")
                .amount(amount)
                .balanceBefore(before)
                .balanceAfter(after)
                .txSignature(txSignature)
                .createdAt(LocalDateTime.now())
                .build());

        List<InternalLoan> openLoans = internalLoanRepository
                .findByGroupIdAndBorrowerMemberIdAndStatus(groupId, member.getId(), "OPEN");
        for (InternalLoan loan : openLoans) {
            if (member.getLockedBalance() <= 0 || loan.getRemainingAmount() <= 0) break;
            long repay = Math.min(member.getLockedBalance(), loan.getRemainingAmount());
            long bBefore = member.getLockedBalance();
            member.setLockedBalance(bBefore - repay);
            loan.setRemainingAmount(loan.getRemainingAmount() - repay);
            if (loan.getRemainingAmount() == 0) {
                loan.setStatus("PAID");
            }
            internalLoanRepository.save(loan);
            groupMemberRepository.save(member);

            balanceLedgerRepository.save(BalanceLedger.builder()
                    .groupId(groupId)
                    .memberId(member.getId())
                    .entryType("LOAN_REPAY")
                    .amount(repay)
                    .balanceBefore(bBefore)
                    .balanceAfter(member.getLockedBalance())
                    .createdAt(LocalDateTime.now())
                    .build());
        }

        return member;
    }

    @Transactional
    public Activity createSharedActivity(Long groupId, Long createdBy, String title, String category,
                                         Long totalAmount, List<Long> participantMemberIds, boolean evadeIfInsufficient) {
        if (participantMemberIds == null || participantMemberIds.isEmpty()) {
            throw new IllegalArgumentException("Phải chọn ít nhất 1 thành viên tham gia hoạt động");
        }
        if (totalAmount == null || totalAmount <= 0) {
            throw new IllegalArgumentException("Tổng chi phí hoạt động phải lớn hơn 0");
        }

        List<GroupMember> participants = groupMemberRepository.findAllById(participantMemberIds);
        if (participants.size() != participantMemberIds.size()) {
            throw new IllegalArgumentException("Danh sách thành viên tham gia không hợp lệ");
        }

        long sharePerPerson = totalAmount / participants.size();

        for (GroupMember m : participants) {
            if ("BANNED".equals(m.getStatus()) && m.getBannedUntil() != null
                    && LocalDateTime.now().isBefore(m.getBannedUntil())) {
                throw new IllegalStateException("Thành viên ID " + m.getId() + " đang bị khóa 7 ngày");
            }
            if (m.getLockedBalance() < sharePerPerson) {
                if (evadeIfInsufficient) {
                    m.setStatus("BANNED");
                    m.setBannedUntil(LocalDateTime.now().plusDays(7));
                    groupMemberRepository.save(m);
                }
                throw new IllegalStateException("Thành viên ID " + m.getId() + " không đủ số dư (" + sharePerPerson + " VNĐ). Giao dịch bị hủy.");
            }
        }

        Activity activity = activityRepository.save(Activity.builder()
                .groupId(groupId)
                .title(title)
                .category(category)
                .totalAmount(totalAmount)
                .status("SETTLED")
                .createdBy(createdBy)
                .createdAt(LocalDateTime.now())
                .build());

        for (GroupMember m : participants) {
            long before = m.getLockedBalance();
            long after = before - sharePerPerson;
            m.setLockedBalance(after);
            groupMemberRepository.save(m);

            activityParticipantRepository.save(ActivityParticipant.builder()
                    .activityId(activity.getId())
                    .memberId(m.getId())
                    .shareAmount(sharePerPerson)
                    .paymentStatus("PAID")
                    .build());

            balanceLedgerRepository.save(BalanceLedger.builder()
                    .groupId(groupId)
                    .memberId(m.getId())
                    .entryType("ACTIVITY_SHARE")
                    .amount(sharePerPerson)
                    .balanceBefore(before)
                    .balanceAfter(after)
                    .createdAt(LocalDateTime.now())
                    .build());
        }

        return activity;
    }
}