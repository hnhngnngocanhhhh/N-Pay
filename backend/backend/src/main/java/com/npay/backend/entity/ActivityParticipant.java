package com.npay.backend.entity;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "activity_participants", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"activity_id", "member_id"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ActivityParticipant {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "activity_id", nullable = false)
    private Long activityId;

    @Column(name = "member_id", nullable = false)
    private Long memberId;

    @Column(name = "share_amount", nullable = false)
    private Long shareAmount;

    @Column(name = "payment_status", nullable = false)
    @Builder.Default
    private String paymentStatus = "PENDING";
}