package com.example.vehiclefit.model;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;

import java.util.List;
import java.util.Map;

/**
 * One catalog entry. {@code seats} lists the seats in each row, front to back; {@code seatsByTrim}
 * overrides it for trims with a different cabin, and {@code sizeByTrim} does the same for {@code size}.
 * {@code tail} is "cargo", "trunk" or "bed".
 */
public record Vehicle(
        String make,
        String model,
        List<String> aliases,
        int yearFrom,
        int yearTo,
        List<String> trims,
        boolean covered,
        List<Integer> seats,
        String tail,
        Map<String, List<Integer>> seatsByTrim,
        String body,
        VehicleSize size,
        Map<String, VehicleSize> sizeByTrim
) {
    public Vehicle {
        aliases = aliases == null ? List.of() : List.copyOf(aliases);
        trims = trims == null ? List.of() : List.copyOf(trims);
        seats = seats == null ? List.of() : List.copyOf(seats);
        seatsByTrim = seatsByTrim == null ? Map.of() : Map.copyOf(seatsByTrim);
        sizeByTrim = sizeByTrim == null ? Map.of() : Map.copyOf(sizeByTrim);
    }

    public boolean includesYear(int year) {
        return year >= yearFrom && year <= yearTo;
    }

    public CabinLayout layoutFor(String trim) {
        if (trim == null) {
            return new CabinLayout(seats, tail, body, size);
        }
        return new CabinLayout(seatsByTrim.getOrDefault(trim, seats), tail, body, sizeByTrim.getOrDefault(trim, size));
    }
}
