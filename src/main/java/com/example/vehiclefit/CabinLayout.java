package com.example.vehiclefit;

import java.util.List;

/** Seats per row (front to back) and what sits behind them: "cargo", "trunk" or "bed". */
public record CabinLayout(List<Integer> seats, String tail) {
}
