'use strict';

import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';

const CMD_PATH = '/home/cosmin/openvpn3/vpn.sh';
const LOG_PREFIX = '[OpenVPN Control]';

const VPNIndicator = GObject.registerClass(
class VPNIndicator extends QuickSettings.SystemIndicator {
    _init(extensionPath, settings) {
        super._init();

        this._log('Extension initializing...');
        this._extensionPath = extensionPath;
        this._settings = settings;
        this._isConnected = false;
        this._vpnIp = null;
        this._userDisconnected = false;  // Track if user manually disconnected
        this._reconnectTimeout = null;
        this._isReconnecting = false;
        this._healthErrors = [];
        this._autoConnectTimeout = null;  // Track auto-connect timeout for cancellation
        this._weInitiatedConnect = false;  // Track if we initiated the connection
        this._settingsChangedId = null;  // Track settings change signal

        // Listen for settings changes to cancel pending operations
        this._settingsChangedId = this._settings.connect('changed', (settings, key) => {
            this._onSettingChanged(key);
        });

        // Run health check
        this._runHealthCheck();

        // Load icons
        this._iconOn = Gio.icon_new_for_string(`${extensionPath}/icons/vpn-on.svg`);
        this._iconOff = Gio.icon_new_for_string(`${extensionPath}/icons/vpn-off.svg`);

        // Create indicator icon in panel
        this._indicator = this._addIndicator();
        this._indicator.gicon = this._iconOff;

        // Create the toggle menu
        this._toggle = new QuickSettings.QuickMenuToggle({
            title: 'VPN',
            toggleMode: false,
        });
        this._toggle.gicon = this._iconOff;

        // Build menu
        this._buildMenu();

        // Add to quick settings
        this.quickSettingsItems.push(this._toggle);

        // Handle toggle click
        this._toggle.connect('clicked', () => {
            if (this._isConnected) {
                this._disconnect();
            } else {
                this._connect();
            }
        });

        // Skip status checks and auto-connect if health check failed
        if (this._healthErrors.length > 0) {
            this._log('Skipping status polling due to health check failure');
            return;
        }

        // Initial status check
        this._updateStatus();

        // Auto-connect if enabled and not already connected
        const autoConnect = this._settings.get_boolean('auto-connect');
        this._log(`Auto-connect setting: ${autoConnect}, isConnected: ${this._isConnected}`);
        if (autoConnect && !this._isConnected) {
            this._log('Auto-connect enabled, will connect in 2 seconds...');
            this._autoConnectTimeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
                this._autoConnectTimeout = null;
                // Re-check setting - user may have disabled it during the delay
                const stillEnabled = this._settings.get_boolean('auto-connect');
                if (stillEnabled && !this._isConnected) {
                    this._connect(true);  // true = auto-connect
                } else if (!stillEnabled) {
                    this._log('Auto-connect was disabled during delay, skipping');
                }
                return GLib.SOURCE_REMOVE;
            });
        }

        // Poll status every 5 seconds
        this._timeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
            this._updateStatus();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _log(message) {
        console.log(`${LOG_PREFIX} ${message}`);
    }

    _onSettingChanged(key) {
        this._log(`Setting changed: ${key}`);

        switch (key) {
            case 'auto-connect':
                // If auto-connect was disabled, cancel any pending auto-connect
                if (!this._settings.get_boolean('auto-connect') && this._autoConnectTimeout) {
                    this._log('Auto-connect disabled, cancelling pending timeout');
                    GLib.Source.remove(this._autoConnectTimeout);
                    this._autoConnectTimeout = null;
                }
                break;

            case 'auto-reconnect':
                // If auto-reconnect was disabled, cancel any pending reconnect
                if (!this._settings.get_boolean('auto-reconnect') && this._reconnectTimeout) {
                    this._log('Auto-reconnect disabled, cancelling pending timeout');
                    GLib.Source.remove(this._reconnectTimeout);
                    this._reconnectTimeout = null;
                    this._isReconnecting = false;
                }
                break;
        }
    }

    _runHealthCheck() {
        this._log('Running health check...');

        // First check if cmd.sh exists
        const cmdFile = Gio.File.new_for_path(CMD_PATH);
        if (!cmdFile.query_exists(null)) {
            this._healthErrors.push(`Script not found: ${CMD_PATH}`);
            this._log(`Health check FAILED: Script not found at ${CMD_PATH}`);
            return;
        }

        // Run the healthcheck command
        try {
            const [ok, stdout, stderr, exitStatus] = GLib.spawn_command_line_sync(`${CMD_PATH} healthcheck`);
            const output = new TextDecoder().decode(stdout).trim();

            if (exitStatus !== 0) {
                // Parse the output for MISSING items
                const lines = output.split('\n');
                for (const line of lines) {
                    if (line.startsWith('MISSING:')) {
                        this._healthErrors.push(line.substring(9).trim());
                    }
                }
                this._log(`Health check FAILED: ${this._healthErrors.join(', ')}`);
            } else {
                this._log('Health check passed');
            }
        } catch (e) {
            this._healthErrors.push(`Health check error: ${e.message}`);
            this._log(`Health check error: ${e.message}`);
        }
    }

    _notify(title, message) {
        if (this._settings.get_boolean('show-notifications')) {
            Main.notify(title, message);
        }
    }

    _buildMenu() {
        // Show health errors if any
        if (this._healthErrors.length > 0) {
            const errorHeader = new PopupMenu.PopupMenuItem('Configuration Error', { reactive: false });
            errorHeader.label.style = 'color: #ff6b6b; font-weight: bold;';
            this._toggle.menu.addMenuItem(errorHeader);

            for (const error of this._healthErrors) {
                const errorItem = new PopupMenu.PopupMenuItem(`  ${error}`, { reactive: false });
                errorItem.label.style = 'color: #ff6b6b;';
                this._toggle.menu.addMenuItem(errorItem);
            }

            this._toggle.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        }

        // Status item
        this._statusItem = new PopupMenu.PopupMenuItem('Checking...', { reactive: false });
        this._toggle.menu.addMenuItem(this._statusItem);

        this._toggle.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Connect item
        this._connectItem = new PopupMenu.PopupMenuItem('Connect VPN');
        this._connectItem.connect('activate', () => this._connect());
        this._toggle.menu.addMenuItem(this._connectItem);

        // Disconnect item
        this._disconnectItem = new PopupMenu.PopupMenuItem('Disconnect VPN');
        this._disconnectItem.connect('activate', () => this._disconnect());
        this._toggle.menu.addMenuItem(this._disconnectItem);

        // Disable connect/disconnect if health check failed
        if (this._healthErrors.length > 0) {
            this._connectItem.sensitive = false;
            this._disconnectItem.sensitive = false;
            this._statusItem.label.text = 'Setup required';
        }

        this._toggle.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Settings item
        this._settingsItem = new PopupMenu.PopupMenuItem('Settings...');
        this._settingsItem.connect('activate', () => {
            this._openSettings();
        });
        this._toggle.menu.addMenuItem(this._settingsItem);
    }

    _openSettings() {
        try {
            GLib.spawn_command_line_async('gnome-extensions prefs openvpn-control@local');
        } catch (e) {
            this._log(`Failed to open settings: ${e.message}`);
        }
    }

    _updateStatus() {
        try {
            const [ok, stdout, stderr, exitStatus] = GLib.spawn_command_line_sync(`${CMD_PATH} ip`);

            if (exitStatus === 0 && stdout && stdout.length > 0) {
                const ip = new TextDecoder().decode(stdout).trim();
                if (ip && ip.length > 0) {
                    this._log(`Status check: connected, IP=${ip}`);
                    this._setConnected(true, ip);
                    return;
                }
            }
            this._log('Status check: disconnected');
            this._setConnected(false, null);
        } catch (e) {
            this._log(`Status check error: ${e.message}`);
            this._setConnected(false, null);
        }
    }

    _setConnected(connected, ip) {
        const wasConnected = this._isConnected;
        this._isConnected = connected;
        this._vpnIp = ip;

        // Update icons
        const icon = connected ? this._iconOn : this._iconOff;
        this._indicator.gicon = icon;
        this._toggle.gicon = icon;
        this._toggle.checked = connected;

        // Update status text
        if (connected && ip) {
            this._statusItem.label.text = `Connected: ${ip}`;
            this._toggle.subtitle = ip;
            // Clear reconnecting state only on NEW connection (state change)
            if (!wasConnected) {
                this._isReconnecting = false;
                // Only reset _userDisconnected if WE initiated this connection
                // External connections should not affect user's disconnect intent
                if (this._weInitiatedConnect) {
                    this._userDisconnected = false;
                    this._weInitiatedConnect = false;
                }
            }
        } else {
            this._statusItem.label.text = 'Disconnected';
            this._toggle.subtitle = null;
        }

        // Update menu items visibility
        this._connectItem.visible = !connected;
        this._disconnectItem.visible = connected;

        // Handle state change
        if (wasConnected !== connected) {
            if (connected) {
                this._log(`State changed: CONNECTED (IP: ${ip})`);
                this._notify('OpenVPN', `Connected: ${ip}`);
            } else if (wasConnected) {
                this._log('State changed: DISCONNECTED');
                this._notify('OpenVPN', 'Disconnected');

                // Auto-reconnect if enabled and user didn't manually disconnect
                if (this._settings.get_boolean('auto-reconnect') &&
                    !this._userDisconnected &&
                    !this._isReconnecting) {
                    this._scheduleReconnect();
                }
            }
        }
    }

    _scheduleReconnect() {
        // Cancel any existing reconnect timeout
        if (this._reconnectTimeout) {
            GLib.Source.remove(this._reconnectTimeout);
            this._reconnectTimeout = null;
        }

        const delay = this._settings.get_int('reconnect-delay');
        this._log(`Scheduling auto-reconnect in ${delay} seconds...`);
        this._notify('OpenVPN', `Reconnecting in ${delay} seconds...`);
        this._isReconnecting = true;

        this._reconnectTimeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delay, () => {
            this._reconnectTimeout = null;
            this._isReconnecting = false;
            // Re-check setting - user may have disabled it during the delay
            const stillEnabled = this._settings.get_boolean('auto-reconnect');
            if (!stillEnabled) {
                this._log('Auto-reconnect was disabled during delay, skipping');
                return GLib.SOURCE_REMOVE;
            }
            if (!this._isConnected && !this._userDisconnected) {
                this._log('Auto-reconnect triggered');
                this._connect(true);  // true = auto-connect
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _connect(isAuto = false) {
        // Cancel any pending auto-connect timeout
        if (this._autoConnectTimeout) {
            GLib.Source.remove(this._autoConnectTimeout);
            this._autoConnectTimeout = null;
        }

        // Mark that we initiated this connection - _userDisconnected will be cleared
        // in _setConnected() when connection actually succeeds
        this._weInitiatedConnect = true;
        const connectType = isAuto ? 'Auto-connect' : 'Connect';
        this._log(`${connectType} requested, running start script...`);
        this._notify('OpenVPN', 'Connecting...');
        try {
            GLib.spawn_command_line_async(`${CMD_PATH} start`);
            // Check status after a delay to allow connection
            GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 3, () => {
                this._updateStatus();
                return GLib.SOURCE_REMOVE;
            });
        } catch (e) {
            this._log(`Connect error: ${e.message}`);
            this._notify('OpenVPN', `Error: ${e.message}`);
        }
    }

    _disconnect() {
        this._userDisconnected = true;  // Mark as user-initiated
        this._isReconnecting = false;
        this._weInitiatedConnect = false;  // Clear any pending connect intention

        // Cancel any pending reconnect
        if (this._reconnectTimeout) {
            GLib.Source.remove(this._reconnectTimeout);
            this._reconnectTimeout = null;
        }

        // Cancel any pending auto-connect
        if (this._autoConnectTimeout) {
            GLib.Source.remove(this._autoConnectTimeout);
            this._autoConnectTimeout = null;
        }

        this._log('Disconnect requested, running stop script...');
        try {
            GLib.spawn_command_line_async(`${CMD_PATH} stop`);
            // Check status after a short delay
            GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                this._updateStatus();
                return GLib.SOURCE_REMOVE;
            });
        } catch (e) {
            this._log(`Disconnect error: ${e.message}`);
            this._notify('OpenVPN', `Error: ${e.message}`);
        }
    }

    destroy() {
        this._log('Extension destroying...');

        if (this._timeout) {
            GLib.Source.remove(this._timeout);
            this._timeout = null;
        }

        if (this._reconnectTimeout) {
            GLib.Source.remove(this._reconnectTimeout);
            this._reconnectTimeout = null;
        }

        if (this._autoConnectTimeout) {
            GLib.Source.remove(this._autoConnectTimeout);
            this._autoConnectTimeout = null;
        }

        // Disconnect settings change listener
        if (this._settingsChangedId) {
            this._settings.disconnect(this._settingsChangedId);
            this._settingsChangedId = null;
        }

        // Disconnect VPN on logout if enabled
        if (this._settings.get_boolean('disconnect-on-logout') && this._isConnected) {
            this._log('Disconnect-on-logout enabled, stopping VPN...');
            try {
                GLib.spawn_command_line_sync(`${CMD_PATH} stop`);
            } catch (e) {
                this._log(`Disconnect-on-logout error: ${e.message}`);
            }
        }

        this.quickSettingsItems.forEach(item => item.destroy());
        super.destroy();
    }
});

export default class OpenVPNControlExtension extends Extension {
    enable() {
        const settings = this.getSettings();
        this._indicator = new VPNIndicator(this.path, settings);
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
    }

    disable() {
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
    }
}
