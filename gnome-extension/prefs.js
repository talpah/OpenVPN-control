'use strict';

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class OpenVPNControlPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        // Create preferences page
        const page = new Adw.PreferencesPage({
            title: 'Settings',
            icon_name: 'preferences-system-symbolic',
        });
        window.add(page);

        // Connection group
        const connectionGroup = new Adw.PreferencesGroup({
            title: 'Connection',
            description: 'VPN connection settings',
        });
        page.add(connectionGroup);

        // Auto-connect toggle
        const autoConnectRow = new Adw.SwitchRow({
            title: 'Auto-connect on startup',
            subtitle: 'Connect to VPN when GNOME starts',
        });
        settings.bind('auto-connect', autoConnectRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        connectionGroup.add(autoConnectRow);

        // Auto-reconnect toggle
        const autoReconnectRow = new Adw.SwitchRow({
            title: 'Auto-reconnect on failure',
            subtitle: 'Automatically reconnect if connection drops',
        });
        settings.bind('auto-reconnect', autoReconnectRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        connectionGroup.add(autoReconnectRow);

        // Reconnect delay
        const reconnectDelayRow = new Adw.SpinRow({
            title: 'Reconnect delay',
            subtitle: 'Seconds to wait before reconnecting',
            adjustment: new Gtk.Adjustment({
                lower: 5,
                upper: 60,
                step_increment: 5,
                page_increment: 10,
                value: settings.get_int('reconnect-delay'),
            }),
        });
        settings.bind('reconnect-delay', reconnectDelayRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        connectionGroup.add(reconnectDelayRow);

        // Disconnect on logout toggle
        const disconnectOnLogoutRow = new Adw.SwitchRow({
            title: 'Disconnect on logout',
            subtitle: 'Stop VPN when logging out or locking screen',
        });
        settings.bind('disconnect-on-logout', disconnectOnLogoutRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        connectionGroup.add(disconnectOnLogoutRow);

        // Notifications group
        const notificationsGroup = new Adw.PreferencesGroup({
            title: 'Notifications',
        });
        page.add(notificationsGroup);

        // Show notifications toggle
        const notificationsRow = new Adw.SwitchRow({
            title: 'Show notifications',
            subtitle: 'Display notifications for VPN events',
        });
        settings.bind('show-notifications', notificationsRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        notificationsGroup.add(notificationsRow);

        // Help group
        const helpGroup = new Adw.PreferencesGroup({
            title: 'Help',
        });
        page.add(helpGroup);

        // View logs row
        const logsRow = new Adw.ActionRow({
            title: 'View logs',
            subtitle: 'journalctl --user -f | grep "OpenVPN Control"',
        });
        const copyButton = new Gtk.Button({
            icon_name: 'edit-copy-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
            tooltip_text: 'Copy command',
        });
        copyButton.connect('clicked', () => {
            const clipboard = Gdk.Display.get_default().get_clipboard();
            clipboard.set('journalctl --user -f | grep "OpenVPN Control"');
        });
        logsRow.add_suffix(copyButton);
        helpGroup.add(logsRow);

        // Manual commands info
        const commandsRow = new Adw.ExpanderRow({
            title: 'Manual commands',
            subtitle: 'Shell commands for manual control',
        });

        const startRow = new Adw.ActionRow({
            title: 'Start VPN',
            subtitle: '/home/cosmin/openvpn3/cmd.sh start',
        });
        commandsRow.add_row(startRow);

        const stopRow = new Adw.ActionRow({
            title: 'Stop VPN',
            subtitle: '/home/cosmin/openvpn3/cmd.sh stop',
        });
        commandsRow.add_row(stopRow);

        const statusRow = new Adw.ActionRow({
            title: 'Check status',
            subtitle: '/home/cosmin/openvpn3/cmd.sh ip',
        });
        commandsRow.add_row(statusRow);

        helpGroup.add(commandsRow);

        window.set_default_size(450, 500);
    }
}
