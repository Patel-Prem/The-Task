package com.example.vehiclefit.model;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;

import java.util.List;

/** {@code layout} is null when the vehicle is not covered. */
public record FitResponse(boolean covered, List<Product> products, CabinLayout layout) {

    public static FitResponse notCovered() {
        return new FitResponse(false, List.of(), null);
    }
}
