package com.example.vehiclefit;

import java.math.BigDecimal;
import java.util.List;

/** {@code zones} are the parts of the cabin the product covers: "row1", "row2", "row3", "cargo" or "trunk". */
public record Product(String sku, String name, String description, BigDecimal price, List<String> zones) {
}
