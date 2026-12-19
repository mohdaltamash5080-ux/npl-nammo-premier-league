// Scoring for practice sessions and a limited-overs match (both innings).

// Fictional teams and players for a made-up league – rename freely.
export const TEAMS = {
  A: {
    id: 'A', name: 'Mumbai Mavericks', short: 'MUM',
    kit: { primary: '#0b4fc4', secondary: '#ffc531', trousers: 0x0a2f7a, helmet: 0x0b3d99, cap: 0x0b3d99, batSticker: '#0b4fc4' },
    players: ['Arjun Rao', 'Kiran Mehta', 'Dev Malhotra', 'Rohan Iyer', 'Vikram Shah', 'Neil Fraser', 'Sameer Khan', 'Pranav Joshi', 'Aditya Nair', 'Zaheer Ali', 'Luke Mason'],
  },
  B: {
    id: 'B', name: 'Chennai Chargers', short: 'CHE',
    kit: { primary: '#f4c20d', secondary: '#0b2a6f', trousers: 0x1c2f66, helmet: 0xe0a800, cap: 0xf4c20d, batSticker: '#e0a800' },
    players: ['Ravi Kumar', 'Dan Cooper', 'Anil Desai', 'Sunil Dutta', 'Rakesh Jain', 'Mo Ahmed', 'Manish Dhar', 'Deepak Sen', 'Mahesh Tiwari', 'Milan Perera', 'Tushar Das'],
  },
};


class Innings {
  constructor(battingTeam, bowlingTeam, overs) {
    this.bat = battingTeam;
    this.bowl = bowlingTeam;
    this.overs = overs;
    this.runs = 0; this.wkts = 0; this.balls = 0; this.extras = 0;
    this.batters = battingTeam.players.map((n) => ({ name: n, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }));
    this.striker = 0; this.nonStriker = 1; this.nextIn = 2;
    this.bowlerIdx = 10;
    this.bowlers = {};
    this.thisOver = [];
    this.target = null;
  }
  get bowler() {
    const name = this.bowl.players[this.bowlerIdx];
    return (this.bowlers[name] ||= { name, runs: 0, balls: 0, wkts: 0 });
  }
  get oversText() { return `${Math.floor(this.balls / 6)}.${this.balls % 6}`; }
  get runRate() { return this.balls ? (this.runs * 6) / this.balls : 0; }
}

export class MatchState {
  constructor(mode, overs = 2) {
    this.mode = mode; // 'batting' | 'bowling' | 'match'
    this.oversPerInnings = mode === 'match' ? overs : 999;
    const userTeam = TEAMS.A, aiTeam = TEAMS.B;
    this.userTeam = userTeam; this.aiTeam = aiTeam;
    if (mode === 'bowling') this.innings = [new Innings(aiTeam, userTeam, this.oversPerInnings)];
    else this.innings = [new Innings(userTeam, aiTeam, this.oversPerInnings)];
    this.current = 0;
    this.finished = false;
    this.result = '';
  }

  get inn() { return this.innings[this.current]; }
  get userBatting() { return this.inn.bat === this.userTeam; }

  /**
   * Records a legal delivery. outcome: { runs, boundary: 4|6|0, wicket: false|'bowled'|'caught'|… }
   * Returns { overComplete, inningsOver }.
   */
  record(outcome) {
    const inn = this.inn;
    const s = inn.batters[inn.striker];
    const b = inn.bowler;
    inn.balls++; b.balls++; s.balls++;
    inn.runs += outcome.runs; s.runs += outcome.runs; b.runs += outcome.runs;
    if (outcome.boundary === 4) s.fours++;
    if (outcome.boundary === 6) s.sixes++;
    let mark = String(outcome.runs || '•');
    if (outcome.wicket) {
      inn.wkts++; b.wkts++; s.out = outcome.wicket;
      mark = 'W';
      if (inn.nextIn < 11) inn.striker = inn.nextIn++;
    } else if (outcome.runs % 2 === 1) {
      [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
    }
    inn.thisOver.push({ mark, cls: outcome.wicket ? 'bw' : outcome.boundary === 6 ? 'b6' : outcome.boundary === 4 ? 'b4' : '' });

    const overComplete = inn.balls % 6 === 0;
    if (overComplete) {
      [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
      inn.bowlerIdx = inn.bowlerIdx === 10 ? 9 : 10;
    }
    let inningsOver = false;
    if (this.mode === 'match') {
      if (inn.wkts >= 10 || inn.balls >= inn.overs * 6) inningsOver = true;
      if (inn.target != null && inn.runs >= inn.target) inningsOver = true;
    }
    return { overComplete, inningsOver };
  }

  startOver() { this.inn.thisOver = []; }

  /** Moves to the second innings or finishes the match; returns a summary string. */
  endInnings() {
    const first = this.innings[0];
    if (this.current === 0 && this.mode === 'match') {
      const second = new Innings(first.bowl, first.bat, this.oversPerInnings);
      second.target = first.runs + 1;
      this.innings.push(second);
      this.current = 1;
      return { title: 'Innings Break', text: `${first.bat.name} ${first.runs}/${first.wkts} (${first.oversText} ov). ${second.bat.name} need ${second.target} to win from ${second.overs * 6} balls. You bowl now!` };
    }
    this.finished = true;
    const inn = this.inn;
    let text;
    if (inn.runs >= inn.target) {
      text = `${inn.bat.name} won by ${10 - inn.wkts} wicket${10 - inn.wkts === 1 ? '' : 's'}`;
    } else if (inn.runs === inn.target - 1) {
      text = 'Match tied!';
    } else {
      text = `${first.bat.name} won by ${inn.target - 1 - inn.runs} run${inn.target - 1 - inn.runs === 1 ? '' : 's'}`;
    }
    this.result = text;
    const userWon = text.startsWith(this.userTeam.name);
    return { title: userWon ? 'You Win! 🏆' : text.includes('tied') ? 'Tied!' : 'Defeat', text: `${text}. ${first.bat.short} ${first.runs}/${first.wkts} · ${inn.bat.short} ${inn.runs}/${inn.wkts}` };
  }

  needText() {
    const inn = this.inn;
    if (inn.target == null) return `RR ${inn.runRate.toFixed(2)}`;
    const need = inn.target - inn.runs;
    const left = inn.overs * 6 - inn.balls;
    return `NEED ${Math.max(0, need)} OFF ${left}`;
  }
}
