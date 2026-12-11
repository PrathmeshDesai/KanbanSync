import mongoose from "mongoose";

export async function connectDB() : Promise<void> {
    try{
        const uri = process.env.MONGO_URI as string;
        await mongoose.connect(uri);
        console.log("DB Connected!!");
    } catch (error) {
        console.log("Database Connection Error " , error);
        process.exit(1);
    }; 

}

//URI -- Universal Resource Identifier