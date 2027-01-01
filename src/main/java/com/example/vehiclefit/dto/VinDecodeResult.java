package com.example.vehiclefit.dto;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.model.*;

public record VinDecodeResult(
        int year,
        String make,
        String model,
        String trim,
        String fuelTypePrimary,
        String fuelTypeSecondary,
        String electrificationLevel,
        String bodyCabType,
        String seats
) {
}
