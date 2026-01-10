# Permission Setup (No Sudo Required!)

This document explains how to set up OpenVPN control without needing sudo passwords.

## Option 1: Linux Capabilities (Recommended)

Instead of using sudo, we can grant specific capabilities to the openvpn binary. This is more secure as it only grants the minimal permissions needed.

### Setup

```bash
# Grant capabilities to openvpn binary
sudo setcap cap_net_admin,cap_net_raw,cap_dac_override+eip $(which openvpn)

# Verify capabilities are set
getcap $(which openvpn)
# Should show: /usr/sbin/openvpn = cap_dac_override,cap_net_admin,cap_net_raw+eip
```

### What these capabilities do:
- `CAP_NET_ADMIN`: Create/modify network interfaces (tun0, tun1)
- `CAP_NET_RAW`: Use raw sockets for VPN traffic
- `CAP_DAC_OVERRIDE`: Read VPN config files regardless of permissions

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

## Option 2: PolicyKit (pkexec)

PolicyKit provides fine-grained permission control with optional GUI password prompts.

### Setup

Create a PolicyKit policy file:

```bash
sudo tee /usr/share/polkit-1/actions/org.openvpn.control.policy > /dev/null << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE policyconfig PUBLIC
 "-//freedesktop//DTD PolicyKit Policy Configuration 1.0//EN"
 "http://www.freedesktop.org/standards/PolicyKit/1/policyconfig.dtd">
<policyconfig>

  <action id="org.openvpn.control.connect">
    <description>Connect to OpenVPN</description>
    <message>Authentication is required to connect to VPN</message>
    <defaults>
      <allow_any>no</allow_any>
      <allow_inactive>no</allow_inactive>
      <allow_active>auth_admin_keep</allow_active>
    </defaults>
    <annotate key="org.freedesktop.policykit.exec.path">/usr/sbin/openvpn</annotate>
  </action>

  <action id="org.openvpn.control.disconnect">
    <description>Disconnect from OpenVPN</description>
    <message>Authentication is required to disconnect from VPN</message>
    <defaults>
      <allow_any>no</allow_any>
      <allow_inactive>no</allow_inactive>
      <allow_active>auth_admin_keep</allow_active>
    </defaults>
    <annotate key="org.freedesktop.policykit.exec.path">/usr/bin/pkill</annotate>
  </action>

  <action id="org.openvpn.control.cleanup">
    <description>Cleanup VPN interfaces</description>
    <message>Authentication is required to cleanup VPN interfaces</message>
    <defaults>
      <allow_any>no</allow_any>
      <allow_inactive>no</allow_inactive>
      <allow_active>auth_admin_keep</allow_active>
    </defaults>
    <annotate key="org.freedesktop.policykit.exec.path">/usr/sbin/ip</annotate>
  </action>

</policyconfig>
EOF
```

### For passwordless PolicyKit (optional):

Create a rule to allow your user without password:

```bash
sudo tee /etc/polkit-1/rules.d/50-openvpn-control.rules > /dev/null << EOF
polkit.addRule(function(action, subject) {
    if ((action.id == "org.openvpn.control.connect" ||
         action.id == "org.openvpn.control.disconnect" ||
         action.id == "org.openvpn.control.cleanup") &&
        subject.user == "$USER") {
        return polkit.Result.YES;
    }
});
EOF
```

### Advantages:
- ✅ Fine-grained control per action
- ✅ Can show GUI password prompts if needed
- ✅ Can be configured per user
- ✅ Integration with system authentication

### Disadvantages:
- ❌ More complex setup
- ❌ Requires PolicyKit daemon running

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

## Option 4: Systemd User Service

Run OpenVPN as a systemd user service with capabilities.

### Setup:

Create `~/.config/systemd/user/openvpn-control@.service`:

```ini
[Unit]
Description=OpenVPN Control for %i
After=network.target

[Service]
Type=simple
ExecStart=/usr/bin/expect %h/openvpn-control/connect.exp %i
Restart=no
AmbientCapabilities=CAP_NET_ADMIN CAP_NET_RAW CAP_DAC_OVERRIDE

[Install]
WantedBy=default.target
```

**Note:** This requires systemd >= 229 and proper capabilities setup.

### Advantages:
- ✅ Integrates with systemd
- ✅ Can be started/stopped via systemctl
- ✅ Automatic logging via journald

### Disadvantages:
- ❌ More complex integration with current script
- ❌ Requires systemd user instance

---

## Recommended Approach

**For most users: Option 1 (Linux Capabilities)**

It's the simplest, most secure, and works reliably. Just remember to reapply capabilities after openvpn package updates:

```bash
# After openvpn updates, run:
sudo setcap cap_net_admin,cap_net_raw,cap_dac_override+eip $(which openvpn)
sudo setcap cap_net_admin+eip /usr/sbin/ip
```

You can create a post-update hook to automate this:

```bash
# For Ubuntu/Debian (apt)
sudo tee /etc/apt/apt.conf.d/99openvpn-capabilities > /dev/null << 'EOF'
DPkg::Post-Invoke {
  "if [ -f /usr/sbin/openvpn ]; then setcap cap_net_admin,cap_net_raw,cap_dac_override+eip /usr/sbin/openvpn; fi";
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
