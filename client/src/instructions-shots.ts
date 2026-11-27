export type ShotBox = { x: number; y: number; width: number; height: number };
export type GuideShot = { image: string; width: number; height: number; targets: Record<string, ShotBox> };
export const instructionsShots: Record<string, GuideShot> = {
  "overview": {
    "image": "/instructions/overview.webp",
    "width": 1600,
    "height": 1200,
    "targets": {
      "views": {
        "x": 1088.4375,
        "y": 15.5,
        "width": 286.890625,
        "height": 46
      },
      "song": {
        "x": 86.5,
        "y": 154,
        "width": 1271.75,
        "height": 50
      },
      "refresh": {
        "x": 1374.25,
        "y": 128,
        "width": 124.25,
        "height": 46
      },
      "part": {
        "x": 1265.5,
        "y": 279.59375,
        "width": 254,
        "height": 48
      },
      "workspace": {
        "x": 66.5,
        "y": 363.203125,
        "width": 1108,
        "height": 63
      },
      "pdf": {
        "x": 1105.03125,
        "y": 371.203125,
        "width": 49.46875,
        "height": 46
      },
      "share": {
        "x": 1396.328125,
        "y": 15.5,
        "width": 145.671875,
        "height": 46
      }
    }
  },
  "chart": {
    "image": "/instructions/chart.webp",
    "width": 1122,
    "height": 1000,
    "targets": {
      "focus": {
        "x": 804.171875,
        "y": 85.703125,
        "width": 83.0625,
        "height": 37
      },
      "follow": {
        "x": 890.234375,
        "y": 85.703125,
        "width": 85.921875,
        "height": 37
      },
      "zoom": {
        "x": 1020.5,
        "y": 85.703125,
        "width": 75,
        "height": 37
      },
      "measure": {
        "x": 101.046875,
        "y": 474.203125,
        "width": 239.703125,
        "height": 263.5
      }
    }
  },
  "mixes": {
    "image": "/instructions/mixes.webp",
    "width": 1120,
    "height": 288,
    "targets": {
      "band": {
        "x": 26.5,
        "y": 80.203125,
        "width": 353.328125,
        "height": 48
      },
      "solo": {
        "x": 383.828125,
        "y": 80.203125,
        "width": 353.328125,
        "height": 48
      },
      "minus": {
        "x": 741.15625,
        "y": 80.203125,
        "width": 353.34375,
        "height": 48
      },
      "sections": {
        "x": 26.5,
        "y": 132.203125,
        "width": 1068,
        "height": 42
      },
      "status": {
        "x": 26.5,
        "y": 176.203125,
        "width": 1068,
        "height": 39
      },
      "download": {
        "x": 26.5,
        "y": 215.203125,
        "width": 134.9375,
        "height": 25
      }
    }
  },
  "transport": {
    "image": "/instructions/transport.webp",
    "width": 1601,
    "height": 109,
    "targets": {
      "current": {
        "x": 65.5,
        "y": 22.609375,
        "width": 143,
        "height": 65.390625
      },
      "previous-next": {
        "x": 229.5,
        "y": 32.296875,
        "width": 149,
        "height": 46
      },
      "play": {
        "x": 275.5,
        "y": 26.796875,
        "width": 57,
        "height": 57
      },
      "loop": {
        "x": 382.5,
        "y": 32.296875,
        "width": 42,
        "height": 46
      },
      "position": {
        "x": 445.5,
        "y": 31.796875,
        "width": 842,
        "height": 47
      },
      "volume-speed": {
        "x": 1308.5,
        "y": 30.296875,
        "width": 211,
        "height": 50
      }
    }
  },
  "passage": {
    "image": "/instructions/passage.webp",
    "width": 336,
    "height": 537,
    "targets": {
      "range": {
        "x": 26.5,
        "y": 59.203125,
        "width": 284,
        "height": 74
      },
      "go": {
        "x": 26.5,
        "y": 142.203125,
        "width": 188.03125,
        "height": 46
      },
      "loop": {
        "x": 218.53125,
        "y": 142.203125,
        "width": 91.96875,
        "height": 46
      },
      "speed": {
        "x": 26.5,
        "y": 220.203125,
        "width": 284,
        "height": 58
      },
      "count": {
        "x": 26.5,
        "y": 327.203125,
        "width": 284,
        "height": 42
      },
      "save": {
        "x": 26.5,
        "y": 382.203125,
        "width": 284,
        "height": 129
      }
    }
  },
  "notes": {
    "image": "/instructions/notes.webp",
    "width": 1120,
    "height": 437,
    "targets": {
      "jump": {
        "x": 30.5,
        "y": 117.9375,
        "width": 65.046875,
        "height": 46
      },
      "compose": {
        "x": 30.5,
        "y": 210.328125,
        "width": 1060,
        "height": 196
      },
      "publish": {
        "x": 979.421875,
        "y": 359.328125,
        "width": 111.078125,
        "height": 46
      },
      "remove": {
        "x": 1023.515625,
        "y": 117.9375,
        "width": 66.984375,
        "height": 46
      }
    }
  },
  "timing": {
    "image": "/instructions/timing.webp",
    "width": 1600,
    "height": 1200,
    "targets": {
      "follow": {
        "x": 919.0625,
        "y": 538.4375,
        "width": 123.09375,
        "height": 42
      },
      "preview": {
        "x": 1045.15625,
        "y": 538.4375,
        "width": 89.34375,
        "height": 42
      },
      "target": {
        "x": 167.984375,
        "y": 1128,
        "width": 82,
        "height": 48
      },
      "mark": {
        "x": 702.5,
        "y": 1115,
        "width": 180,
        "height": 54
      },
      "advance": {
        "x": 65.5,
        "y": 1173,
        "width": 104,
        "height": 22
      },
      "save": {
        "x": 1365.5,
        "y": 1128,
        "width": 154,
        "height": 48
      }
    }
  },
  "timing-table": {
    "image": "/instructions/timing-table.webp",
    "width": 1120,
    "height": 1100,
    "targets": {
      "time": {
        "x": 246.265625,
        "y": 834.71875,
        "width": 144,
        "height": 39
      },
      "verified": {
        "x": 737.96875,
        "y": 842.21875,
        "width": 24,
        "height": 24
      },
      "listen": {
        "x": 924.984375,
        "y": 835.71875,
        "width": 38,
        "height": 37
      },
      "interpolate": {
        "x": 30.5,
        "y": 700.921875,
        "width": 242.578125,
        "height": 46
      },
      "backup": {
        "x": 908.859375,
        "y": 700.921875,
        "width": 181.640625,
        "height": 46
      }
    }
  },
  "library": {
    "image": "/instructions/library.webp",
    "width": 1466,
    "height": 220,
    "targets": {
      "import": {
        "x": 811.625,
        "y": 23,
        "width": 627.875,
        "height": 47
      },
      "folder": {
        "x": 811.625,
        "y": 122,
        "width": 627.875,
        "height": 75
      }
    }
  },
  "live-player": {
    "image": "/instructions/live-player.webp",
    "width": 1600,
    "height": 1200,
    "targets": {
      "connection": {
        "x": 154.609375,
        "y": 30,
        "width": 1269.921875,
        "height": 69
      },
      "part": {
        "x": 18,
        "y": 150,
        "width": 593.421875,
        "height": 48
      },
      "second": {
        "x": 1220.84375,
        "y": 150,
        "width": 205.03125,
        "height": 48
      },
      "stand": {
        "x": 1440.53125,
        "y": 41.5,
        "width": 126.46875,
        "height": 46
      },
      "notation": {
        "x": 18,
        "y": 236.84375,
        "width": 1549,
        "height": 810.359375
      },
      "browse": {
        "x": 459.875,
        "y": 1126.5,
        "width": 391.46875,
        "height": 52
      },
      "rejoin": {
        "x": 603.921875,
        "y": 1126.5,
        "width": 129.953125,
        "height": 52
      },
      "jump": {
        "x": 879.34375,
        "y": 1126.5,
        "width": 245.765625,
        "height": 52
      },
      "share": {
        "x": 1433.875,
        "y": 150,
        "width": 133.125,
        "height": 48
      }
    }
  },
  "live-director": {
    "image": "/instructions/live-director.webp",
    "width": 1600,
    "height": 1200,
    "targets": {
      "next": {
        "x": 462.515625,
        "y": 1121.5,
        "width": 288.015625,
        "height": 62
      },
      "jump": {
        "x": 898.34375,
        "y": 1126.5,
        "width": 224.125,
        "height": 52
      },
      "session": {
        "x": 758.53125,
        "y": 1126.5,
        "width": 111.8125,
        "height": 52
      }
    }
  }
};
