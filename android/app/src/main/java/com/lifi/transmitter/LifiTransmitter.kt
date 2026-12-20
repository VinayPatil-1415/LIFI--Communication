package com.lifi.transmitter

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import kotlinx.coroutines.delay

data class PulseStep(val onMs: Long, val offMs: Long)

object LifiProtocol {
    const val START_ON_MS = 380L
    const val END_ON_MS = 560L
    const val BIT_0_MS = 70L
    const val BIT_1_MS = 190L
    const val GAP_OFF_MS = 100L

    val LEGACY_MESSAGES = listOf(
        "hi" to 230L,
        "hello" to 520L,
        "how are you?" to 760L,
        "I am fine" to 960L,
        "ok" to 1160L,
        "good morning" to 1360L,
        "good afternoon" to 1560L,
        "good evening" to 1760L,
        "thank you" to 1960L,
        "sorry" to 2200L
    )

    fun buildUnlimitedPulses(text: String): List<PulseStep> {
        val bytes = text.trim().take(64).toByteArray(Charsets.UTF_8)
        val pulses = mutableListOf<PulseStep>()
        pulses += PulseStep(START_ON_MS, GAP_OFF_MS)
        for (b in bytes) {
            val unsigned = b.toInt() and 0xFF
            for (bit in 7 downTo 0) {
                val isOne = ((unsigned shr bit) and 1) == 1
                pulses += PulseStep(if (isOne) BIT_1_MS else BIT_0_MS, GAP_OFF_MS)
            }
        }
        pulses += PulseStep(END_ON_MS, 100L)
        return pulses
    }

    fun buildLegacyPulse(text: String): PulseStep? {
        val clean = text.trim()
        val match = LEGACY_MESSAGES.firstOrNull { it.first.equals(clean, ignoreCase = true) }
        return match?.let { PulseStep(it.second, 120L) }
    }
}

class TorchController(context: Context) {
    private val cameraManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
    private val cameraId: String? = findFlashCameraId()

    private fun findFlashCameraId(): String? {
        return try {
            cameraManager.cameraIdList.firstOrNull { id ->
                val chars = cameraManager.getCameraCharacteristics(id)
                val hasFlash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
                val facing = chars.get(CameraCharacteristics.LENS_FACING)
                hasFlash && facing == CameraCharacteristics.LENS_FACING_BACK
            } ?: cameraManager.cameraIdList.firstOrNull { id ->
                cameraManager.getCameraCharacteristics(id)
                    .get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            }
        } catch (_: Exception) {
            null
        }
    }

    fun hasFlash(): Boolean = cameraId != null

    fun setTorch(on: Boolean) {
        val id = cameraId ?: return
        try {
            cameraManager.setTorchMode(id, on)
        } catch (_: Exception) {
        }
    }

    suspend fun transmit(
        pulses: List<PulseStep>,
        isCancelled: () -> Boolean,
        onProgress: (Int) -> Unit
    ) {
        try {
            pulses.forEachIndexed { idx, step ->
                if (isCancelled()) return
                setTorch(true)
                delay(step.onMs)
                if (isCancelled()) return
                setTorch(false)
                delay(step.offMs)
                onProgress(((idx + 1) * 100) / pulses.size)
            }
        } finally {
            setTorch(false)
        }
    }
}
