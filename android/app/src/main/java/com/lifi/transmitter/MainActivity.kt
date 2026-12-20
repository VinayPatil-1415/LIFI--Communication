package com.lifi.transmitter

import android.app.Dialog
import android.os.Bundle
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.ProgressBar
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.Toolbar
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {

    private lateinit var torchController: TorchController
    private lateinit var messageInput: EditText
    private lateinit var sendButton: Button
    private lateinit var statusText: TextView
    private lateinit var progressBar: ProgressBar
    private lateinit var modePill: TextView

    private var unlimitedMode = true
    private var txJob: Job? = null
    @Volatile
    private var cancelled = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        val toolbar = findViewById<Toolbar>(R.id.toolbar)
        setSupportActionBar(toolbar)

        torchController = TorchController(this)
        messageInput = findViewById(R.id.messageInput)
        sendButton = findViewById(R.id.sendButton)
        statusText = findViewById(R.id.statusText)
        progressBar = findViewById(R.id.progressBar)
        modePill = findViewById(R.id.modePill)

        sendButton.setOnClickListener {
            if (txJob?.isActive == true) {
                cancelled = true
                txJob?.cancel()
            } else {
                startTransmission()
            }
        }

        modePill.setOnClickListener { toggleMode() }
        updateModeUI()
    }

    override fun onCreateOptionsMenu(menu: Menu): Boolean {
        menuInflater.inflate(R.menu.main_menu, menu)
        return true
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        return when (item.itemId) {
            R.id.action_about -> {
                showAboutDialog()
                true
            }
            R.id.action_toggle_mode -> {
                toggleMode()
                true
            }
            R.id.action_test_torch -> {
                testTorch()
                true
            }
            else -> super.onOptionsItemSelected(item)
        }
    }

    private fun toggleMode() {
        unlimitedMode = !unlimitedMode
        updateModeUI()
        statusText.text = if (unlimitedMode) {
            "Unlimited Text mode active"
        } else {
            "10-Word Legacy mode active"
        }
    }

    private fun updateModeUI() {
        if (unlimitedMode) {
            messageInput.hint = getString(R.string.hint_unlimited)
            modePill.text = "Mode: Unlimited Text (tap to switch)"
        } else {
            messageInput.hint = getString(R.string.hint_legacy)
            modePill.text = "Mode: 10-Word Legacy (tap to switch)"
        }
    }

    private fun startTransmission() {
        if (!torchController.hasFlash()) {
            statusText.text = "No camera flashlight found on device"
            return
        }

        val text = messageInput.text.toString().trim()
        if (text.isEmpty()) {
            statusText.text = "Please enter a message"
            return
        }

        val pulses = if (unlimitedMode) {
            LifiProtocol.buildUnlimitedPulses(text)
        } else {
            val single = LifiProtocol.buildLegacyPulse(text)
            if (single == null) {
                statusText.text = "Not in 10 preset words. Switch to Unlimited Text!"
                return
            }
            listOf(single)
        }

        cancelled = false
        sendButton.text = getString(R.string.stop)
        progressBar.visibility = View.VISIBLE
        progressBar.progress = 0
        statusText.text = "Transmitting..."

        txJob = lifecycleScope.launch {
            try {
                torchController.transmit(
                    pulses = pulses,
                    isCancelled = { cancelled },
                    onProgress = { pct ->
                        progressBar.progress = pct
                        statusText.text = "Transmitting... $pct%"
                    }
                )
                statusText.text = if (cancelled) "Transmission cancelled" else "Data sent!"
            } finally {
                torchController.setTorch(false)
                sendButton.text = getString(R.string.send)
                progressBar.visibility = View.GONE
            }
        }
    }

    private fun testTorch() {
        if (txJob?.isActive == true || !torchController.hasFlash()) return
        lifecycleScope.launch {
            statusText.text = "Testing torch (500ms)..."
            torchController.setTorch(true)
            delay(500)
            torchController.setTorch(false)
            statusText.text = "Torch test complete!"
        }
    }

    private fun showAboutDialog() {
        val dialog = Dialog(this)
        dialog.setContentView(R.layout.dialog_about)

        val info = dialog.findViewById<TextView>(R.id.aboutModeInfo)
        val list = dialog.findViewById<TextView>(R.id.aboutPresetList)
        val ok = dialog.findViewById<TextView>(R.id.aboutOkBtn)

        info.text = if (unlimitedMode) {
            "Active Mode: Unlimited Text\nType any word or sentence (up to 64 chars). Requires lifi_unlimited_receiver.ino on Arduino Uno."
        } else {
            "Active Mode: 10-Word Legacy\nCompatible with your original 10-word Arduino Uno sketch."
        }

        val lines = LifiProtocol.LEGACY_MESSAGES.mapIndexed { idx, pair ->
            "${idx + 1}. ${pair.first}"
        }.joinToString("\n")
        list.text = "10-Word Preset Data:\n$lines"

        ok.setOnClickListener { dialog.dismiss() }
        dialog.show()
    }

    override fun onPause() {
        super.onPause()
        cancelled = true
        torchController.setTorch(false)
    }
}
