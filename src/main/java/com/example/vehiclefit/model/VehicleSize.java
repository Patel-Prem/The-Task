package com.example.vehiclefit.model;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;

/**
 * Outside measurements in centimetres, from NHTSA's Canadian Vehicle Specifications.
 * {@code hood} runs from the front bumper to the base of the windshield. {@code bed} is the box length,
 * for pickups only. {@code beltline} is the height of the side windows' lower edge above the bottom of
 * the door sill, {@code glass} the height of the side windows (not given for the convertible) and
 * {@code roofWidth} the widest part of the roof.
 */
public record VehicleSize(int length, int width, int wheelbase, int frontOverhang, int hood, Integer bed,
                          int height, int beltline, Integer glass, int roofWidth) {
}
