package com.npay.backend.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "internal_loans")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class InternalLoan {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "group_id", nullable = false)
    private Long groupId;

    @Column(name = "lender_member_id", nullable = false)
    private Long lenderMemberId;

    @Column(name = "borrower_member_id", nullable = false)
    private Long borrowerMemberId;

    @Column(name = "principal_amount", nullable = false)
    private Long principalAmount;

    @Column(name = "remaining_amount", nullable = false)
    private Long remainingAmount;

    @Column(nullable = false)
    @Builder.Default
    private String status = "OPEN";

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}