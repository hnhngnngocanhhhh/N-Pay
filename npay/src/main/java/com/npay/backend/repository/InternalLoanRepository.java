package com.npay.backend.repository;

import com.npay.backend.entity.InternalLoan;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface InternalLoanRepository extends JpaRepository<InternalLoan, Long> {
    List<InternalLoan> findByGroupIdAndBorrowerMemberIdAndStatus(Long groupId, Long borrowerMemberId, String status);
}