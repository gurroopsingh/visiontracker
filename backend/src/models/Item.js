import mongoose from "mongoose";

const CATEGORIES = [
  "Electronics",
  "Clothing",
  "Books & Stationery",
  "Accessories",
  "ID & Cards",
  "Bags & Luggage",
  "Keys",
  "Sports Equipment",
  "Other",
];

const itemSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["lost", "found"],
      required: [true, "Item type (lost or found) is required"],
    },
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
      maxlength: [120, "Title cannot exceed 120 characters"],
    },
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
      maxlength: [1000, "Description cannot exceed 1000 characters"],
    },
    category: {
      type: String,
      required: [true, "Category is required"],
      enum: CATEGORIES,
    },
    brand: {
      type: String,
      trim: true,
      default: "",
    },
    color: {
      type: String,
      trim: true,
      default: "",
    },
    location: {
      type: String,
      required: [true, "Location is required"],
      trim: true,
    },
    date: {
      type: Date,
      required: [true, "Date is required"],
    },
    mobileNo: {
      type: String,
      trim: true,
      default: "",
      validate: {
        validator: (value) => {
          if (!value) return true;
          const digits = value.replace(/\D/g, "");
          return /^[+]?[\d\s()-]{7,20}$/.test(value) && digits.length >= 7 && digits.length <= 15;
        },
        message: "Please provide a valid mobile number (7-15 digits).",
      },
    },
    additionalDetails: {
      type: String,
      trim: true,
      default: "",
    },
    imageUrl: {
      type: String,
      default: null,
      // Primary image URL (first entry of imageUrls for backward compatibility)
    },
    imageUrls: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ["active", "resolved", "closed"],
      default: "active",
    },
    verifiedRecovered: {
      type: Boolean,
      default: false,
    },
    verifiedRecoveredAt: {
      type: Date,
      default: null,
    },
    verifiedRecoveredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    flags: [
      {
        reportedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
        reason: {
          type: String,
          enum: ["fake", "duplicate", "spam", "other"],
          required: true,
        },
        details: {
          type: String,
          trim: true,
          maxlength: [300, "Report details cannot exceed 300 characters"],
          default: "",
        },
        createdAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    // Reference to the User who reported this item
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Index for search and filter performance
itemSchema.index({ type: 1, status: 1 });
itemSchema.index({ category: 1 });
itemSchema.index({ reportedBy: 1 });

const Item = mongoose.model("Item", itemSchema);
export default Item;
