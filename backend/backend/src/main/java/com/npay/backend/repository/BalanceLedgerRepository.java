package com.npay.backend.repository;

import com.npay.backend.entity.BalanceLedger;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface BalanceLedgerRepository extends JpaRepository<BalanceLedger, Long> {
    List<BalanceLedger> findByGroupIdOrderByCreatedAtDesc(Long groupId);
}