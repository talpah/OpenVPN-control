# OpenVPN Control - GNOME Shell Extension

A GNOME Shell extension to control OpenVPN connections from the system tray.

## Features

- System tray icon with VPN status indicator
- Quick connect/disconnect from dropdown menu
- Shows VPN IP address when connected
- Auto-connect on GNOME startup
- Auto-reconnect on connection failure
- Desktop notifications for VPN events
- Settings panel for configuration
- Health check to verify setup

## Requirements

The extension requires the following files in `/home/cosmin/openvpn3/`:

| File | Description |
|------|-------------|
| `cmd.sh` | Main control script (start/stop/ip/healthcheck) |
| `start.sh` | Script to initiate VPN connection |
| `stop.sh` | Script to terminate VPN connection |
| `*.ovpn` | OpenVPN configuration file |
| `login.conf` | Login credentials file |

### System Dependencies

```bash
sudo apt install openvpn jq
```

## Setup

### 1. Verify Health Check

Run the health check to see if all required files are present:

```bash
/home/cosmin/openvpn3/cmd.sh healthcheck
```

Expected output if everything is configured:
```
OK
```

If files are missing, you'll see:
```
MISSING: login.conf
MISSING: No .ovpn config file found
```

### 2. Create Required Files

**login.conf** - Contains your VPN credentials:
```
your_username
your_password
```

**start.sh** - Example script to start VPN:
```bash
#!/bin/bash
SCRIPT_DIR="$(dirname "$(readlink -f "$0")")"
sudo openvpn --config "$SCRIPT_DIR/your-config.ovpn" \
    --auth-user-pass "$SCRIPT_DIR/login.conf" \
    --daemon
```

**stop.sh** - Example script to stop VPN:
```bash
#!/bin/bash
sudo pkill -f "openvpn.*your-config.ovpn"
```

Make scripts executable:
```bash
chmod +x /home/cosmin/openvpn3/*.sh
```

### 3. Enable the Extension

After restarting GNOME Shell:

```bash
gnome-extensions enable openvpn-control@local
```

Or use GNOME Extensions app / Extension Manager.

## Usage

### Manual Commands

```bash
# Start VPN
/home/cosmin/openvpn3/cmd.sh start

# Stop VPN
/home/cosmin/openvpn3/cmd.sh stop

# Check VPN IP (returns IP if connected, empty if not)
/home/cosmin/openvpn3/cmd.sh ip

# Run health check
/home/cosmin/openvpn3/cmd.sh healthcheck
```

### View Logs

```bash
journalctl --user -f | grep "OpenVPN Control"
```

## Settings

Access settings from:
- The extension's dropdown menu → "Settings..."
- `gnome-extensions prefs openvpn-control@local`

### Available Options

| Setting | Description |
|---------|-------------|
| Auto-connect on startup | Connect to VPN when GNOME starts |
| Auto-reconnect on failure | Automatically reconnect if connection drops |
| Reconnect delay | Seconds to wait before attempting reconnect |
| Show notifications | Display desktop notifications for VPN events |

## Troubleshooting

### Extension not appearing
- Restart GNOME Shell (log out/in on Wayland, Alt+F2 → `r` on X11)
- Check logs: `journalctl --user -b | grep openvpn-control`

### Health check errors
- Run `/home/cosmin/openvpn3/cmd.sh healthcheck` to see what's missing
- Ensure all required files exist and have correct permissions

### VPN won't connect
- Test manually: `/home/cosmin/openvpn3/cmd.sh start`
- Check OpenVPN logs: `sudo journalctl -u openvpn` or `/var/log/syslog`
- Verify sudo permissions for openvpn command

## File Structure

```
~/.local/share/gnome-shell/extensions/openvpn-control@local/
├── metadata.json      # Extension metadata
├── extension.js       # Main extension code
├── prefs.js          # Settings UI
├── schemas/          # GSettings schemas
│   └── org.gnome.shell.extensions.openvpn-control.gschema.xml
│   └── gschemas.compiled
├── icons/
│   ├── vpn-on.svg    # Connected icon
│   └── vpn-off.svg   # Disconnected icon
└── README.md         # This file
```

## License

MIT License
