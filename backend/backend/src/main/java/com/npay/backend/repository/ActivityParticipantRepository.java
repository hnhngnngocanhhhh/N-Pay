package com.npay.backend.repository;

import com.npay.backend.entity.ActivityParticipant;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ActivityParticipantRepository extends JpaRepository<ActivityParticipant, Long> {
    List<ActivityParticipant> findByActivityId(Long activityId);
}