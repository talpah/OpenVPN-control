# Permission Setup (No Sudo Required!)

This document explains how to set up OpenVPN control without needing sudo passwords.

We provide multiple approaches, with **Linux Capabilities** being the recommended option for security and simplicity.

## Option 1: Linux Capabilities (Recommended)

Instead of using sudo, we can grant specific capabilities to the openvpn binary. This is more secure as it only grants the minimal permissions needed.

### Setup

```bash
# Grant capabilities to openvpn binary
sudo setcap cap_net_admin,cap_net_raw+eip $(which openvpn)

# Verify capabilities are set
getcap $(which openvpn)
# Should show: /usr/sbin/openvpn cap_net_admin,cap_net_raw+eip
```

### What these capabilities do:
- `CAP_NET_ADMIN`: Create/modify network interfaces (tun0, tun1)
- `CAP_NET_RAW`: Use raw sockets for VPN traffic

**Note:** We deliberately do NOT use `CAP_DAC_OVERRIDE` as it would allow openvpn to read any file on the system (including /etc/shadow), creating a security risk. Instead, ensure your .ovpn config and certificate files are readable by your user:

```bash
# Make VPN configs readable by your user (recommended: 600 for security)
chmod 600 *.ovpn  # Only you can read/write (most secure)

# Alternative if other users need read access:
# chmod 644 *.ovpn  # Everyone can read, only you can write (less secure)
```

**Security note**: Use `600` (owner-only) to prevent other users on the system from reading your VPN credentials and certificates.

### Cleanup permissions for ip command

For deleting network interfaces without sudo:

```bash
sudo setcap cap_net_admin+eip $(which ip)
```

### Advantages:
- ✅ No sudo password needed
- ✅ More secure (minimal permissions)
- ✅ Works system-wide
- ✅ Survives reboots

### Disadvantages:
- ❌ Capabilities may be reset on package upgrades (need to reapply)
- ⚠️ **Security consideration**: Capabilities are granted to the global binary, allowing ALL users on the system to use openvpn with elevated network privileges
  - Acceptable for single-user systems or trusted multi-user environments
  - On shared/untrusted systems, consider using Option 2 (Passwordless Sudo) instead, which restricts access to specific users

---

## Option 2: Passwordless Sudo

Use sudoers configuration to allow specific commands without password prompts.

### Setup

From the openvpn-control directory:

```bash
sudo sh -c "cat > /etc/sudoers.d/openvpn-control << EOF
$USER ALL=(root) NOPASSWD: /usr/bin/expect $PWD/connect.exp *
$USER ALL=(root) NOPASSWD: /usr/bin/pkill -f *openvpn*
$USER ALL=(root) NOPASSWD: /usr/sbin/ip link delete tun0
$USER ALL=(root) NOPASSWD: /usr/sbin/ip link delete tun1
EOF" && sudo chmod 0440 /etc/sudoers.d/openvpn-control
```

### Advantages:
- ✅ Simple and well-understood
- ✅ Works on all systems
- ✅ Already integrated with vpn.sh

### Disadvantages:
- ❌ Requires sudo (less secure than capabilities)
- ❌ Path-specific (breaks if you move the directory)

---

## Option 3: User Groups

Some distributions create an `openvpn` group. Adding your user to this group may allow running openvpn without sudo.

### Check if openvpn group exists:

```bash
getent group openvpn
```

### If it exists, add your user:

```bash
sudo usermod -a -G openvpn $USER
```

Then **log out and back in** for group membership to take effect.

### Disadvantages:
- ❌ Not all distributions support this
- ❌ May not handle all operations (like interface cleanup)

---

## Recommended Approach

**For most users: Option 1 (Linux Capabilities)**

It's the simplest, most secure, and works reliably. Just remember to reapply capabilities after openvpn package updates:

```bash
# After openvpn updates, run:
sudo setcap cap_net_admin,cap_net_raw+eip $(which openvpn)
sudo setcap cap_net_admin+eip $(which ip)
```

You can create a post-update hook to automate this (optional):

```bash
# For Ubuntu/Debian (apt) - OPTIONAL
sudo tee /etc/apt/apt.conf.d/99openvpn-capabilities > /dev/null << 'EOF'
DPkg::Post-Invoke {
  "OVPN=$(command -v openvpn 2>/dev/null) && [ -n \"$OVPN\" ] && setcap cap_net_admin,cap_net_raw+eip \"$OVPN\"";
  "IP=$(command -v ip 2>/dev/null) && [ -n \"$IP\" ] && setcap cap_net_admin+eip \"$IP\"";
};
EOF
```

**Security Warning**: The apt hook automatically reapplies capabilities after every package update. While convenient, this means:
- Capabilities persist even if intentionally removed
- On multi-user systems, this permanently grants network privileges to all users
- Consider using a manual helper script instead if security is a primary concern

Alternative manual approach:
```bash
# Create a helper script instead
cat > ~/reapply-vpn-caps.sh << 'EOF'
#!/bin/bash
sudo setcap cap_net_admin,cap_net_raw+eip $(command -v openvpn)
sudo setcap cap_net_admin+eip $(command -v ip)
echo "Capabilities reapplied successfully"
EOF
chmod +x ~/reapply-vpn-caps.sh

# Run manually after openvpn updates:
~/reapply-vpn-caps.sh
```

## Migrating from Sudo to Capabilities

If you've been using the sudo approach and want to switch to capabilities:

1. **Disconnect any running VPN connection first** (while still using sudo):
   ```bash
   ./vpn.sh stop
   ```

2. **Set up capabilities**:
   ```bash
   sudo setcap cap_net_admin,cap_net_raw+eip $(which openvpn)
   sudo setcap cap_net_admin+eip $(which ip)
   ```

3. **Verify capabilities are set**:
   ```bash
   getcap $(which openvpn)
   getcap $(which ip)
   ```

4. **Test the new setup**:
   ```bash
   ./vpn.sh start  # Should work without password prompt
   ```

5. **Remove sudo configuration** (optional):
   ```bash
   sudo rm /etc/sudoers.d/openvpn-control
   ```

**Note**: If you have VPN connections running as root (started with sudo), you'll need to stop them with sudo before the capability-based approach can manage them. The script only manages processes owned by your user.

---

## Testing

After setting up permissions, test without sudo:

```bash
# Should work without password prompt:
./vpn.sh start
./vpn.sh status
./vpn.sh stop
```
