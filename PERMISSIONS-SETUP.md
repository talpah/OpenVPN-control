# Permission Setup (No Sudo Required!)

This document explains how to set up OpenVPN control without needing sudo passwords.

We provide three approaches, with **Linux Capabilities** being the recommended option for security and simplicity.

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
# Make VPN configs readable by your user
chmod 600 ~/.config/openvpn/*.ovpn  # or wherever you store them
# Or for the current directory
chmod 644 *.ovpn
```

### Cleanup permissions for ip command

For deleting network interfaces without sudo:

```bash
sudo setcap cap_net_admin+eip /usr/sbin/ip
```

### Advantages:
- ✅ No sudo password needed
- ✅ More secure (minimal permissions)
- ✅ Works system-wide
- ✅ Survives reboots

### Disadvantages:
- ❌ Capabilities may be reset on package upgrades (need to reapply)
- ❌ All users can use openvpn (if this is a concern)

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
sudo setcap cap_net_admin+eip /usr/sbin/ip
```

You can create a post-update hook to automate this:

```bash
# For Ubuntu/Debian (apt)
sudo tee /etc/apt/apt.conf.d/99openvpn-capabilities > /dev/null << 'EOF'
DPkg::Post-Invoke {
  "if [ -f /usr/sbin/openvpn ]; then setcap cap_net_admin,cap_net_raw+eip /usr/sbin/openvpn; fi";
  "if [ -f /usr/sbin/ip ]; then setcap cap_net_admin+eip /usr/sbin/ip; fi";
};
EOF
```

## Testing

After setting up permissions, test without sudo:

```bash
# Should work without password prompt:
./vpn.sh start
./vpn.sh status
./vpn.sh stop
```
