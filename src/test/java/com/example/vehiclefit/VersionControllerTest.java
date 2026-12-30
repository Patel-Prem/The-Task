package com.example.vehiclefit;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class VersionControllerTest {

    @Test
    void returnsLocalWhenCommitIsMissingOrBlank() {
        assertThat(new VersionController(null).getVersion()).containsEntry("version", "local");
        assertThat(new VersionController("").getVersion()).containsEntry("version", "local");
        assertThat(new VersionController("   ").getVersion()).containsEntry("version", "local");
    }

    @Test
    void returnsFirstSevenCharsOfFullCommitHash() {
        VersionController controller = new VersionController("a1b2c3d4e5f60718293a4b5c6d7e8f9012345678");
        assertThat(controller.getVersion()).containsEntry("version", "a1b2c3d");
    }

    @Test
    void returnsShortCommitHashAsIs() {
        VersionController controller = new VersionController("  abc12  ");
        assertThat(controller.getVersion()).containsEntry("version", "abc12");
    }
}
