# OpenVPN Control

A simple OpenVPN client with TOTP support and GNOME Shell integration.

Features:

- One-command VPN connection with automatic TOTP generation
- GNOME Shell quick settings toggle
- Auto-reconnect on connection drop
- Handles orphaned kernel tunnels (DCO)

## Quick Start

```bash
# 1. Clone and enter directory
git clone https://github.com/yourusername/openvpn-control.git
cd openvpn-control

# 2. Add your .ovpn file
cp /path/to/your-vpn.ovpn ./

# 3. Create config (set OVPN_PROFILE to your .ovpn filename)
cp config.conf.example config.conf
nano config.conf

# 4. Test
./vpn.sh healthcheck
./vpn.sh start

# 5. (Optional) Install GNOME extension
cp -r gnome-extension ~/.local/share/gnome-shell/extensions/openvpn-control@local
# Log out and back in, then enable via Extensions app
```

## Requirements

### System Packages

**Ubuntu/Debian:**
```bash
sudo apt install openvpn openvpn-dco-dkms expect oathtool jq ethtool
```

**Fedora:**
```bash
sudo dnf install openvpn expect oathtool jq ethtool
```

**Arch:**
```bash
sudo pacman -S openvpn expect oath-toolkit jq ethtool
```

### Permissions Setup (Choose One)

**Option 1: Linux Capabilities (Recommended - No sudo needed!)**

Grant specific capabilities to openvpn and ip binaries:

```bash
# Grant capabilities to openvpn
sudo setcap cap_net_admin,cap_net_raw+eip $(which openvpn)

# Grant capabilities to ip (for cleanup)
sudo setcap cap_net_admin+eip $(which ip)

# Verify
getcap $(which openvpn)
getcap $(which ip)
```

**Note:** Ensure your .ovpn config file and any referenced certificates are readable by your user (not root-only).

**Security consideration**: Capabilities are granted to the system-wide openvpn binary, allowing all users to create VPN connections. This is fine for single-user systems but may not be suitable for shared/multi-user environments. For user-specific restrictions, use Option 2 (Passwordless Sudo) instead.

The script will automatically detect capabilities and run without sudo!

**Option 2: Passwordless sudo (Fallback)**

If you prefer sudo or capabilities don't work, run from the openvpn-control directory:

```bash
sudo sh -c "cat > /etc/sudoers.d/openvpn-control << EOF
$USER ALL=(root) NOPASSWD: /usr/bin/expect $PWD/connect.exp *
$USER ALL=(root) NOPASSWD: /usr/bin/pkill -f *openvpn*
$USER ALL=(root) NOPASSWD: /usr/sbin/ip link delete tun0
$USER ALL=(root) NOPASSWD: /usr/sbin/ip link delete tun1
EOF" && sudo chmod 0440 /etc/sudoers.d/openvpn-control
```

**See [PERMISSIONS-SETUP.md](PERMISSIONS-SETUP.md) for detailed setup instructions and alternative permission options.**

## Configuration

### config.conf

```bash
# VPN profile config file (must exist in same directory)
OVPN_PROFILE="your-vpn.ovpn"

# Credentials
USERNAME="your_username"
PASSWORD="your_password"

# TOTP secret (base32 encoded)
TOTP_SECRET="YOUR_BASE32_TOTP_SECRET"
```

### Getting Your TOTP Secret

Your VPN administrator should provide the TOTP secret. It's a base32-encoded string (letters A-Z and digits 2-7).

**If you have a QR code:**

1. Use a QR decoder to extract the URL
2. The secret is in the URL: `otpauth://totp/...?secret=YOURSECRETHERE&...`

**If you have it in an authenticator app:**

- Some apps (like Aegis) let you export/view the secret
- You may need to ask your admin for the raw secret

**Test your secret:**
```bash
oathtool --totp --base32 "YOURSECRET"
# Should output a 6-digit code matching your authenticator app
```

### Getting Your .ovpn File

Your VPN administrator should provide an `.ovpn` configuration file. Place it in the same directory as `vpn.sh`.

If you need to modify it to work with this setup, ensure it:

- Does NOT have `auth-user-pass` with a file path (credentials come from expect script)
- Has the CA certificate embedded or referenced correctly

## Usage

```bash
# Connect to VPN
./vpn.sh start

# Disconnect
./vpn.sh stop

# Check status
./vpn.sh status

# Get IP (for scripts)
./vpn.sh ip

# Verify setup
./vpn.sh healthcheck
```

## GNOME Shell Extension

The extension adds a VPN toggle to the quick settings panel.

### Installation

Run from the openvpn-control directory (`$PWD` expands to the full path):

```bash
# Copy extension
cp -r gnome-extension ~/.local/share/gnome-shell/extensions/openvpn-control@local

# Set CMD_PATH to current directory
sed -i "s|CMD_PATH = '.*'|CMD_PATH = '$PWD/vpn.sh'|" ~/.local/share/gnome-shell/extensions/openvpn-control@local/extension.js
```

Then restart GNOME Shell and enable:

- **X11:** Press `Alt+F2`, type `r`, press Enter
- **Wayland:** Log out and back in

```bash
gnome-extensions enable openvpn-control@local
```

### Extension Settings

Open the extension preferences to configure:

- **Auto-connect on startup** - Connect when GNOME starts
- **Auto-reconnect on failure** - Reconnect if connection drops
- **Reconnect delay** - Seconds to wait before reconnecting
- **Disconnect on logout** - Stop VPN when logging out
- **Show notifications** - Desktop notifications for VPN events

## Troubleshooting

### Check logs

```bash
# Script logs
./vpn.sh status

# GNOME extension logs
journalctl --user -f | grep "OpenVPN Control"

# OpenVPN logs
sudo tail -f /var/log/syslog | grep openvpn
```

### Healthcheck fails

Run `./vpn.sh healthcheck` to see what's missing:

- `connect.exp` - The expect script for TOTP handling
- `config.conf` - Your configuration file
- `*.ovpn` - VPN configuration file
- System commands - Install missing packages

### Connection hangs

The expect script waits for "Enter Authenticator Code" prompt. If your VPN uses different text, edit `connect.exp`:

```expect
expect {
    "YOUR PROMPT TEXT HERE" {
        send "$totp\r"
        ...
    }
}
```

### Orphaned tunnel

If the VPN process dies but the tunnel interface remains:

```bash
./vpn.sh stop  # Automatically cleans up orphaned DCO tunnels
```

### TOTP code rejected

- Check your system clock is synchronized: `timedatectl status`
- Verify the secret: `oathtool --totp --base32 "YOURSECRET"` should match your authenticator app
- Some servers have a time window tolerance - try a fresh code

## How It Works

1. `vpn.sh start` loads config and generates a TOTP code using `oathtool`
2. It runs `openvpn` via an `expect` script that handles the TOTP prompt
3. OpenVPN connects using the kernel DCO (Data Channel Offload) for better performance
4. The GNOME extension polls `vpn.sh ip` every 5 seconds to check status
5. On disconnect, orphaned DCO tunnels are cleaned up automatically

## License

MIT
