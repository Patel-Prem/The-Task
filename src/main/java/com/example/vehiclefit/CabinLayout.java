package com.example.vehiclefit;

import java.util.List;

/**
 * What the page needs to draw the vehicle from above: seats per row (front to back), what sits behind
 * them ("cargo", "trunk" or "bed"), the body type and the real size.
 */
public record CabinLayout(List<Integer> seats, String tail, String body, VehicleSize size) {
}
