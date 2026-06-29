import mongoose from "mongoose";

const snakePlayerSchema = new mongoose.Schema(
  {
    playerKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    edCoins: {
      type: Number,
      default: 0,
      min: 0,
    },
    playsUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

export default mongoose.models.SnakePlayer || mongoose.model("SnakePlayer", snakePlayerSchema);
