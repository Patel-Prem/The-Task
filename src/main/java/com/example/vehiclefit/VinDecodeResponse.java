package com.example.vehiclefit;

import java.util.List;

public record VinDecodeResponse(
        String status,
        Integer year,
        String make,
        String model,
        String trim,
        List<String> trims,
        List<Product> products
) {
}
