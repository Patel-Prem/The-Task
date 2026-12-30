package com.example.vehiclefit;

import java.util.List;

/** {@code layout} is null when the vehicle is not covered. */
public record FitResponse(boolean covered, List<Product> products, CabinLayout layout) {

    public static FitResponse notCovered() {
        return new FitResponse(false, List.of(), null);
    }
}
