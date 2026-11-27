from flask import Flask, jsonify
from flask_cors import CORS
from gpiozero import OutputDevice

app = Flask(__name__)
CORS(app)

# active_high=False and initial_value=True keeps the relay energized at startup
# so the Normally Closed (NC) circuit stays open (door locked).
lock = OutputDevice(22, active_high=False, initial_value=True)


@app.route("/status", methods=["GET"])
def status():
    return jsonify({"online": True}), 200


@app.route("/unlock", methods=["POST"])
def unlock():
    lock.off()  # De-energizes relay -> closes NC circuit -> retracts bolt
    print("Door Unlocked")
    return jsonify({"ok": True, "state": "unlocked"}), 200


@app.route("/lock", methods=["POST"])
def relock():
    lock.on()  # Re-energizes relay -> opens NC circuit -> extends bolt
    print("Door Locked")
    return jsonify({"ok": True, "state": "locked"}), 200


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)