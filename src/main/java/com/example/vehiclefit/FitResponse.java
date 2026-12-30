package com.example.vehiclefit;

import java.util.List;

public record FitResponse(boolean covered, List<Product> products) {
}
