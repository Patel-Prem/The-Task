package com.example.vehiclefit.model;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.validation.*;
import com.example.vehiclefit.dto.*;

import java.util.List;

/**
 * What the page needs to draw the vehicle: seats per row (front to back), what sits behind
 * them ("cargo", "trunk" or "bed"), the body type and the real size.
 */
public record CabinLayout(List<Integer> seats, String tail, String body, VehicleSize size) {
}
