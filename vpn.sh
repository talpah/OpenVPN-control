#!/bin/bash
#
# OpenVPN Control Script
# Commands: start [profile], stop, status, ip, healthcheck
#

set -e

SCRIPT_DIR="$(dirname "$(readlink -f "$0")")"

# --- Helper Functions ---

load_config() {
    if [ ! -f "$SCRIPT_DIR/config.conf" ]; then
        echo "Error: config.conf not found. Copy config.conf.example and fill in your values."
        exit 1
    fi
    . "$SCRIPT_DIR/config.conf"
}

get_tunnel_interface() {
    if ip link show tun0 > /dev/null 2>&1; then
        echo "tun0"
    elif ip link show tun1 > /dev/null 2>&1; then
        echo "tun1"
    fi
}

is_tunnel_alive() {
    local tun="$1"
    [ -z "$tun" ] && return 1

    # Check if DCO tunnel has a running process
    local driver=$(ethtool -i "$tun" 2>/dev/null | grep "^driver:" | awk '{print $2}')
    if [ "$driver" = "ovpn-dco" ]; then
        pgrep -x openvpn > /dev/null 2>&1 || return 1
    fi
    return 0
}

# --- Commands ---

cmd_start() {
    load_config

    if [ -z "$OVPN_PROFILE" ]; then
        echo "Error: OVPN_PROFILE not set in config.conf"
        exit 1
    fi

    if [ -z "$TOTP_SECRET" ]; then
        echo "Error: TOTP_SECRET not set in config.conf"
        exit 1
    fi

    # Generate TOTP and connect
    local totp=$(oathtool --totp --base32 "$TOTP_SECRET")

    # Try without sudo if openvpn has capabilities, otherwise use sudo
    if command -v openvpn > /dev/null 2>&1; then
        local ovpn_bin=$(which openvpn)
        local caps=$(getcap "$ovpn_bin" 2>/dev/null || echo "")
        # Check for both required capabilities
        if echo "$caps" | grep -q "cap_net_admin" && echo "$caps" | grep -q "cap_net_raw"; then
            # Capabilities are set, run without sudo
            /usr/bin/expect "$SCRIPT_DIR/connect.exp" "$totp" "$SCRIPT_DIR/$OVPN_PROFILE"
        else
            # No capabilities, fall back to sudo
            sudo /usr/bin/expect "$SCRIPT_DIR/connect.exp" "$totp" "$SCRIPT_DIR/$OVPN_PROFILE"
        fi
    else
        echo "Error: openvpn not found"
        exit 1
    fi
}

cmd_stop() {
    # Kill openvpn process if running
    if pgrep -x openvpn > /dev/null 2>&1; then
        # Check if we own the process
        local openvpn_pids=$(pgrep -u "$USER" -x openvpn)
        if [ -n "$openvpn_pids" ]; then
            # We own it, can kill directly
            /usr/bin/pkill -u "$USER" -f "openvpn --config"
        else
            # Need sudo
            sudo /usr/bin/pkill -f "openvpn --config"
        fi
        sleep 1
    fi

    # Try openvpn3 session cleanup
    openvpn3 session-manage -D -I tun0 2>/dev/null || true
    openvpn3 session-manage -D -I tun1 2>/dev/null || true

    # Clean up orphaned DCO tunnels
    for tun in tun0 tun1; do
        if ip link show "$tun" > /dev/null 2>&1; then
            local driver=$(ethtool -i "$tun" 2>/dev/null | grep "^driver:" | awk '{print $2}')
            if [ "$driver" = "ovpn-dco" ]; then
                echo "Cleaning up orphaned DCO tunnel: $tun"
                # Try without sudo first if ip has capabilities
                if getcap /usr/sbin/ip 2>/dev/null | grep -q "cap_net_admin"; then
                    /usr/sbin/ip link delete "$tun" 2>/dev/null || true
                else
                    sudo /usr/sbin/ip link delete "$tun" 2>/dev/null || true
                fi
            fi
        fi
    done
}

cmd_ip() {
    local tun=$(get_tunnel_interface)
    [ -z "$tun" ] && exit 1

    is_tunnel_alive "$tun" || exit 1

    ip -j addr show "$tun" | jq -r '.[] | select(any(.flags[]; . == "UP")) | .addr_info[] | select(.family == "inet") | .local'
}

cmd_status() {
    local tun=$(get_tunnel_interface)
    if [ -z "$tun" ]; then
        echo "Disconnected"
        exit 1
    fi

    if ! is_tunnel_alive "$tun"; then
        echo "Disconnected (orphaned tunnel)"
        exit 1
    fi

    local ip=$(ip -j addr show "$tun" | jq -r '.[] | .addr_info[] | select(.family == "inet") | .local')
    echo "Connected: $ip"
}

cmd_healthcheck() {
    local errors=0

    # Required files
    for file in connect.exp config.conf; do
        if [ ! -f "$SCRIPT_DIR/$file" ]; then
            echo "MISSING: $file"
            errors=$((errors + 1))
        fi
    done

    # VPN config
    if ! ls "$SCRIPT_DIR"/*.ovpn > /dev/null 2>&1; then
        echo "MISSING: No .ovpn config file found"
        errors=$((errors + 1))
    fi

    # Required commands
    for cmd in openvpn jq expect oathtool ethtool; do
        if ! command -v "$cmd" > /dev/null 2>&1; then
            echo "MISSING: $cmd command not installed"
            errors=$((errors + 1))
        fi
    done

    if [ $errors -eq 0 ]; then
        echo "OK"
        exit 0
    else
        exit 1
    fi
}

cmd_help() {
    echo "Usage: $0 <command>"
    echo ""
    echo "Commands:"
    echo "  start        Connect to VPN"
    echo "  stop         Disconnect VPN"
    echo "  status       Show connection status"
    echo "  ip           Output VPN IP address (for scripts)"
    echo "  healthcheck  Verify configuration"
    echo "  help         Show this help"
}

# --- Main ---

case "${1:-help}" in
    start)       cmd_start ;;
    stop)        cmd_stop ;;
    status)      cmd_status ;;
    ip)          cmd_ip ;;
    healthcheck) cmd_healthcheck ;;
    help|*)      cmd_help ;;
esac
