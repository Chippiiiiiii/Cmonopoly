const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

const STARTING_CAPITAL = 1000000;

let teams = {}; // store team capital

let auction = {
  active: false,
  basePrice: 0,
  endTime: null,
  bids: {},
  lastResult: null
};

io.on("connection", (socket) => {

  // TEAM JOIN
  socket.on("joinTeam", (teamId) => {

    if (!teams[teamId]) {
      teams[teamId] = {
        capital: STARTING_CAPITAL
      };
    }

    socket.emit("updateCapital", teams[teamId].capital);
  });

  // ADMIN START AUCTION
  socket.on("startAuction", ({ basePrice, duration }) => {

    auction.active = true;
    auction.basePrice = basePrice;
    auction.endTime = Date.now() + duration * 1000;
    auction.bids = {};
    auction.lastResult = null;

    io.emit("auctionStarted", {
      basePrice,
      endTime: auction.endTime
    });
  });

  // PLACE BID
  socket.on("placeBid", ({ teamId, amount }) => {

    if (!auction.active) return;
    if (Date.now() > auction.endTime) return;
    if (!teams[teamId]) return;

    const currentBid = auction.bids[teamId]?.amount || auction.basePrice;
    const availableCapital = teams[teamId].capital;

    if (amount > currentBid && amount <= availableCapital) {

      auction.bids[teamId] = {
        amount,
        timestamp: Date.now()
      };

      socket.emit("updateBid", amount);
      io.emit("adminUpdate", auction.bids);
    }
  });

  // AUTO CLOSE
  setInterval(() => {

    if (auction.active && Date.now() > auction.endTime) {

      auction.active = false;

      let winner = null;
      let highest = 0;
      let earliestTime = Infinity;

      for (let team in auction.bids) {
        const bid = auction.bids[team];

        if (
          bid.amount > highest ||
          (bid.amount === highest && bid.timestamp < earliestTime)
        ) {
          highest = bid.amount;
          winner = team;
          earliestTime = bid.timestamp;
        }
      }

      // Deduct capital from winner
      if (winner) {
        teams[winner].capital -= highest;

        io.emit("capitalUpdated", {
          teamId: winner,
          capital: teams[winner].capital
        });
      }

      auction.lastResult = { winner, highest };

      io.emit("auctionEnded", { winner, highest });
    }

  }, 1000);

});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log("Server running on port " + PORT);
});
