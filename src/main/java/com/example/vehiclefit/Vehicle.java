package com.example.vehiclefit;

import java.util.List;

public record Vehicle(
        String make,
        String model,
        int yearFrom,
        int yearTo,
        List<String> trims,
        boolean covered
) {
    public Vehicle {
        trims = trims == null ? List.of() : List.copyOf(trims);
    }

    public boolean includesYear(int year) {
        return year >= yearFrom && year <= yearTo;
    }
}
