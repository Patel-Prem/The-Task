package com.example.vehiclefit;

import java.util.List;

public record SearchResult(
        int year,
        String make,
        String model,
        List<String> trims,
        boolean covered
) {
}
