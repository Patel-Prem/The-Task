package com.example.vehiclefit.model;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "vehicle_requests")
public class VehicleRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "vehicle_year", nullable = false)
    private int year;

    @Column(nullable = false, length = 60)
    private String make;

    @Column(nullable = false, length = 80)
    private String model;

    @Column(name = "vehicle_trim", length = 80)
    private String trim;

    @Column(nullable = false, length = 254)
    private String email;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected VehicleRequest() {
    }

    public VehicleRequest(int year, String make, String model, String trim, String email) {
        this.year = year;
        this.make = make;
        this.model = model;
        this.trim = trim;
        this.email = email;
        this.createdAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public int getYear() {
        return year;
    }

    public String getMake() {
        return make;
    }

    public String getModel() {
        return model;
    }

    public String getTrim() {
        return trim;
    }

    public String getEmail() {
        return email;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
