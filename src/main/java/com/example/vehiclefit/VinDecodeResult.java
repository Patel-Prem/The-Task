package com.example.vehiclefit;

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
