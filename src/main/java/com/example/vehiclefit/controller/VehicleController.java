package com.example.vehiclefit.controller;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;
import com.example.vehiclefit.model.*;

import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api")
public class VehicleController {

    private final CatalogService catalogService;

    public VehicleController(CatalogService catalogService) {
        this.catalogService = catalogService;
    }

    @GetMapping("/options")
    public List<String> getOptions(
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) String make,
            @RequestParam(required = false) String model
    ) {
        return catalogService.getOptions(year, make, model);
    }

    @GetMapping("/fit")
    public FitResponse checkFit(
            @RequestParam Integer year,
            @RequestParam String make,
            @RequestParam String model,
            @RequestParam(required = false) String trim
    ) {
        return catalogService.checkFit(year, make, model, trim);
    }

    @GetMapping("/search")
    public List<SearchResult> search(@RequestParam(required = false) String q) {
        return catalogService.search(q);
    }
}
