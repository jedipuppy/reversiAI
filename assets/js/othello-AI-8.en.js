// My AI (8×8 board): give every possible move a "score" and play the move with the highest score.

//----------------------
// Things to adjust
//----------------------
// The score of each square on the board (the higher the score, the more the AI wants to play there). The top left is A1
const boardScore = [
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1]
];
// How much the AI cares about the number of flipped discs (positive: wants to flip many; negative: wants to flip few)
const flipFactor = 1;

//----------------------
// Below is the basic way of thinking
//----------------------
// game is the current position. It is always seen from the point of view of "me, the player to move" (my disc = 1, opponent's disc = -1, empty = 0).
//   game.moves  ... the list of possible moves (move.row = row, move.col = column, move.flips = number of discs flipped, move.openness = openness)
//     (also move.theirMoves = the number of moves the opponent can play after this move, move.stable = the number of my stable discs after this move)
//     (and move.theirCorners = the number of corners the opponent can play, move.frontier = the number of my frontier discs, move.oddRegion = 1 if the empty region has an odd number of squares)
//   game.empties ... the number of empty squares
function chooseMove(game) {
    // Give every possible move a score
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + flipFactor * move.flips;
    }
    // Return the move with the highest score (random if tied)
    return bestMove(game.moves);
}
