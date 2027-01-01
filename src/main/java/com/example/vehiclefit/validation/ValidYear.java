package com.example.vehiclefit.validation;
import com.example.vehiclefit.repository.*;
import com.example.vehiclefit.service.*;
import com.example.vehiclefit.controller.*;
import com.example.vehiclefit.dto.*;
import com.example.vehiclefit.model.*;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.time.Year;

@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = ValidYear.Validator.class)
public @interface ValidYear {

    int MIN_YEAR = 1980;

    String message() default "year is out of range";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<ValidYear, Integer> {

        @Override
        public boolean isValid(Integer value, ConstraintValidatorContext context) {
            if (value == null) {
                return true;
            }
            int maxYear = Year.now().getValue() + 1;
            if (value < MIN_YEAR || value > maxYear) {
                context.disableDefaultConstraintViolation();
                context.buildConstraintViolationWithTemplate(
                        "must be between " + MIN_YEAR + " and " + maxYear
                ).addConstraintViolation();
                return false;
            }
            return true;
        }
    }
}
