package com.example.vehiclefit;

import java.util.List;
import java.util.Map;

/**
 * One catalog entry. {@code seats} lists the seats in each row, front to back; {@code seatsByTrim}
 * overrides it for trims with a different cabin. {@code tail} is "cargo", "trunk" or "bed".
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
        Map<String, List<Integer>> seatsByTrim
) {
    public Vehicle {
        aliases = aliases == null ? List.of() : List.copyOf(aliases);
        trims = trims == null ? List.of() : List.copyOf(trims);
        seats = seats == null ? List.of() : List.copyOf(seats);
        seatsByTrim = seatsByTrim == null ? Map.of() : Map.copyOf(seatsByTrim);
    }

    public boolean includesYear(int year) {
        return year >= yearFrom && year <= yearTo;
    }

    public CabinLayout layoutFor(String trim) {
        List<Integer> rows = trim == null ? seats : seatsByTrim.getOrDefault(trim, seats);
        return new CabinLayout(rows, tail);
    }
}
