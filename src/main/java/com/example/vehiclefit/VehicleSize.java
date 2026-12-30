package com.example.vehiclefit;

/**
 * Outside measurements in centimetres, from NHTSA's Canadian Vehicle Specifications.
 * {@code hood} runs from the front bumper to the base of the windshield. {@code bed} is the box length,
 * for pickups only.
 */
public record VehicleSize(int length, int width, int wheelbase, int frontOverhang, int hood, Integer bed) {
}
