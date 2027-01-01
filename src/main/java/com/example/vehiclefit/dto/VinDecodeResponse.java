package com.example.vehiclefit.dto;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.model.*;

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
