package com.example.vehiclefit.dto;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.model.*;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record VehicleRequestDto(
        @NotNull(message = "is required")
        @ValidYear
        Integer year,

        @NotBlank(message = "is required")
        @Size(max = 60, message = "must be at most 60 characters")
        String make,

        @NotBlank(message = "is required")
        @Size(max = 80, message = "must be at most 80 characters")
        String model,

        @Size(max = 80, message = "must be at most 80 characters")
        String trim,

        @NotBlank(message = "is required")
        @Email(regexp = "^[^@\\s]+@[^@\\s.]+(\\.[^@\\s.]+)+$", message = "must be a valid email address")
        @Size(max = 254, message = "must be at most 254 characters")
        String email
) {
    public VehicleRequestDto {
        make = stripToNull(make);
        model = stripToNull(model);
        trim = stripToNull(trim);
        email = stripToNull(email);
    }

    private static String stripToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.strip();
    }
}
