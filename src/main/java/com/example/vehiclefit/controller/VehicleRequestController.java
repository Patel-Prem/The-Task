package com.example.vehiclefit.controller;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;
import com.example.vehiclefit.model.*;

import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/requests")
public class VehicleRequestController {

    private final VehicleRequestRepository repository;

    public VehicleRequestController(VehicleRequestRepository repository) {
        this.repository = repository;
    }

    @PostMapping
    public ResponseEntity<VehicleRequestResponse> createRequest(@Valid @RequestBody VehicleRequestDto dto) {
        VehicleRequest saved = repository.save(new VehicleRequest(
                dto.year(),
                dto.make(),
                dto.model(),
                dto.trim(),
                dto.email()
        ));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(new VehicleRequestResponse(saved.getId(), "Request saved"));
    }
}
