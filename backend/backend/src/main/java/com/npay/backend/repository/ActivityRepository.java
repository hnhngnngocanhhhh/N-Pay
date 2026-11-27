package com.npay.backend.repository;

import com.npay.backend.entity.Activity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ActivityRepository extends JpaRepository<Activity, Long> {
    List<Activity> findByGroupIdOrderByCreatedAtDesc(Long groupId);
}